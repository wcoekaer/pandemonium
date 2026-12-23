// Draws the app icon in every size.
import AppKit
let out = CommandLine.arguments[1]
func draw(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let g = NSGraphicsContext.current!.cgContext, s = CGFloat(px) / 1024
    g.scaleBy(x: s, y: s)
    func color(_ r: CGFloat, _ gr: CGFloat, _ b: CGFloat, _ a: CGFloat = 1) -> CGColor { CGColor(red: r / 255, green: gr / 255, blue: b / 255, alpha: a) }
    func glow(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ c: CGColor) { g.drawRadialGradient(CGGradient(colorsSpace: nil, colors: [c, c.copy(alpha: 0)!] as CFArray, locations: [0, 1])!, startCenter: CGPoint(x: x, y: y), startRadius: 0, endCenter: CGPoint(x: x, y: y), endRadius: r, options: []) }
    g.addPath(CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 186, cornerHeight: 186, transform: nil)); g.clip()
    g.setFillColor(color(4, 6, 11)); g.fill(CGRect(x: 0, y: 0, width: 1024, height: 1024))
    glow(300, 760, 520, color(74, 40, 110, 0.75)); glow(780, 260, 520, color(16, 92, 96, 0.75)); glow(512, 512, 330, color(255, 122, 61, 0.45))
    for (r, w, a) in [(300.0, 16.0, 1.0), (300.0, 54.0, 0.16), (238.0, 5.0, 0.5), (356.0, 5.0, 0.35)] as [(CGFloat, CGFloat, CGFloat)] {
        g.setStrokeColor(color(143, 245, 220, a)); g.setLineWidth(w); g.setLineCap(.round)
        for (from, to) in r == 300 ? [(0.25, 2.1), (2.45, 3.75), (4.1, 5.95)] : [(0.0, 6.2832)] as [(CGFloat, CGFloat)] { g.addArc(center: CGPoint(x: 512, y: 512), radius: r, startAngle: from, endAngle: to, clockwise: false); g.strokePath() }
    }
    func shape(_ p: [(CGFloat, CGFloat)], _ c: CGColor) { g.setFillColor(c); g.move(to: CGPoint(x: p[0].0, y: p[0].1)); p.dropFirst().forEach { g.addLine(to: CGPoint(x: $0.0, y: $0.1)) }; g.closePath(); g.fillPath() }
    shape([(512, 752), (624, 512), (512, 512)], color(255, 176, 128)); shape([(512, 752), (400, 512), (512, 512)], color(255, 122, 61)); shape([(512, 272), (624, 512), (512, 512)], color(224, 88, 30)); shape([(512, 272), (400, 512), (512, 512)], color(176, 60, 16))
    shape([(256, 512), (360, 574), (360, 450)], color(127, 140, 255)); shape([(768, 512), (664, 574), (664, 450)], color(127, 140, 255))
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}
for (name, px) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] { try! draw(px).write(to: URL(fileURLWithPath: "\(out)/icon_\(name).png")) }
