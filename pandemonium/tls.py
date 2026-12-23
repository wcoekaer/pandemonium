"""A certificate authority of our own, good only for the names and private addresses of this console."""

import datetime
import ipaddress
import os
import socket
import ssl
import subprocess

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

PRIVATE = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16"]


def own_names(extra=()):
    """Everything this Mac is called: names from the configuration, its Bonjour name, its addresses."""
    names = {"localhost", "127.0.0.1"} | {str(x) for x in extra}
    host = socket.gethostname().split(".")[0]
    names.add(host + ".local")
    try:
        local = subprocess.run(["scutil", "--get", "LocalHostName"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5).stdout.decode().strip()
        if local:
            names.add(local + ".local")
    except (OSError, subprocess.TimeoutExpired):
        pass
    try:
        out = subprocess.run(["/sbin/ifconfig"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5).stdout.decode()
        names |= {x.split()[1] for x in out.splitlines() if x.strip().startswith("inet ")}
    except (OSError, subprocess.TimeoutExpired):
        pass
    return {n.lower() for n in names}


def address(name):
    try:
        return ipaddress.ip_address(name)
    except ValueError:
        return None


def private(name):
    a = address(name)
    return a is not None and any(a in ipaddress.ip_network(n) for n in PRIVATE)


def write(path, data):
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
        f.write(data)


def pem(key):
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


def limits(names):
    """What the authority may vouch for. If its key were stolen, it would be of no use for any other site."""
    trees = [x509.DNSName("local"), x509.DNSName("localhost")] + [x509.IPAddress(ipaddress.ip_network(n)) for n in PRIVATE]
    for n in sorted(names):
        if address(n) is None and not n.endswith(".local") and n != "localhost":
            trees.append(x509.DNSName(n))
        elif address(n) is not None and not private(n):
            trees.append(x509.IPAddress(ipaddress.ip_network(n)))
    return trees


def ensure(folder, extra=()):
    """Makes what is missing, or renews it. Returns (certificate file, key file, authority file)."""
    folder.mkdir(parents=True, exist_ok=True)
    os.chmod(folder, 0o700)
    ca_key, ca_crt, key, crt = (folder / n for n in ("authority.key", "authority.crt", "console.key", "console.crt"))
    names, now, day = own_names(extra), datetime.datetime.now(datetime.timezone.utc), datetime.timedelta(days=1)
    trees = limits(names)
    authority = None
    if ca_key.exists() and ca_crt.exists():
        authority = x509.load_pem_x509_certificate(ca_crt.read_bytes())
        have = authority.extensions.get_extension_for_class(x509.NameConstraints).value.permitted_subtrees
        if not all(t in have for t in trees) or end(authority) - now < 30 * day:
            authority = None                    # a name it may not vouch for: a new one is needed
    if authority:
        signer = serialization.load_pem_private_key(ca_key.read_bytes(), None)
    else:
        signer = ec.generate_private_key(ec.SECP256R1())
        me = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Pandemonium on " + socket.gethostname().split(".")[0])])
        authority = (x509.CertificateBuilder().subject_name(me).issuer_name(me).public_key(signer.public_key()).serial_number(x509.random_serial_number())
                     .not_valid_before(now - day).not_valid_after(now + 3650 * day)
                     .add_extension(x509.BasicConstraints(True, 0), True)
                     .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), True)
                     .add_extension(x509.SubjectKeyIdentifier.from_public_key(signer.public_key()), False)
                     .add_extension(x509.NameConstraints(trees, None), True).sign(signer, hashes.SHA256()))
        write(ca_key, pem(signer))
        write(ca_crt, authority.public_bytes(serialization.Encoding.PEM))
        crt.unlink(missing_ok=True)
    if crt.exists() and key.exists():
        old = x509.load_pem_x509_certificate(crt.read_bytes())
        alt = old.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
        have = {str(x.value).lower() for x in alt}
        if names <= have and end(old) - now > 30 * day:
            return crt, key, ca_crt
        names |= {n for n in have if private(n)}         # addresses of other networks this Mac was on
    leaf = ec.generate_private_key(ec.SECP256R1())
    alt = [x509.IPAddress(address(n)) if address(n) is not None else x509.DNSName(n) for n in sorted(names)]
    signed = (x509.CertificateBuilder().subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Pandemonium")])).issuer_name(authority.subject)
              .public_key(leaf.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now - day).not_valid_after(now + 390 * day)
              .add_extension(x509.SubjectAlternativeName(alt), False).add_extension(x509.BasicConstraints(False, None), True)
              .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), False)
              .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(signer.public_key()), False).sign(signer, hashes.SHA256()))
    write(key, pem(leaf))
    write(crt, signed.public_bytes(serialization.Encoding.PEM) + authority.public_bytes(serialization.Encoding.PEM))
    return crt, key, ca_crt


def end(c):
    return c.not_valid_after_utc if hasattr(c, "not_valid_after_utc") else c.not_valid_after.replace(tzinfo=datetime.timezone.utc)


def fingerprint(ca_crt):
    """The authority's SHA-256 fingerprint, to compare by eye with what the Mac app shows."""
    raw = x509.load_pem_x509_certificate(ca_crt.read_bytes()).fingerprint(hashes.SHA256()).hex().upper()
    return ":".join(raw[i:i + 2] for i in range(0, 64, 2))


def context(crt, key):
    c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    c.minimum_version = ssl.TLSVersion.TLSv1_2
    c.load_cert_chain(crt, key)
    return c
