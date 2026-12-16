import Foundation
import CoreGraphics
import ImageIO
import PDFKit

@main struct TestPDF {
    static func main() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: dir) }
        let pdf = dir.appendingPathComponent("test.pdf")
        var rect = CGRect(x: 0, y: 0, width: 80, height: 40)
        let ctx = CGContext(pdf as CFURL, mediaBox: &rect, nil)!
        for i in 0...2 {
            ctx.beginPDFPage(nil)
            ctx.setFillColor(gray: CGFloat(i)/2, alpha: 1)
            ctx.fill(rect)
            ctx.endPDFPage()
        }
        ctx.closePDF()
        let converter = FileConverter()
        // EXIF 6 rotates a landscape sensor image to portrait.
        let photo = dir.appendingPathComponent("portrait.jpg")
        let pixels = CGContext(data: nil, width: 96, height: 48, bitsPerComponent: 8,
                               bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                               bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        let jpeg = CGImageDestinationCreateWithURL(photo as CFURL, "public.jpeg" as CFString, 1, nil)!
        CGImageDestinationAddImage(jpeg, pixels.makeImage()!, [kCGImagePropertyOrientation: 6] as CFDictionary)
        precondition(CGImageDestinationFinalize(jpeg))
        let portrait = try converter.convert(sourceURL: photo, to: .png)[0]
        let png = CGImageSourceCreateWithURL(portrait as CFURL, nil)!
        let image = CGImageSourceCreateImageAtIndex(png, 0, nil)!
        precondition(image.width == 48 && image.height == 96)
        let rotated = dir.appendingPathComponent("rotated.pdf")
        let document = PDFDocument(url: pdf)!
        document.page(at: 0)!.rotation = 90
        precondition(document.write(to: rotated))
        let pages = try converter.convert(sourceURL: rotated, to: .png)
        let rotatedSource = CGImageSourceCreateWithURL(pages[0] as CFURL, nil)!
        let rotatedImage = CGImageSourceCreateImageAtIndex(rotatedSource, 0, nil)!
        precondition(rotatedImage.height > rotatedImage.width)
        let first = try converter.convert(sourceURL: pdf, to: .png)
        let second = try converter.convert(sourceURL: pdf, to: .png)
        precondition(first.count == 3 && second.count == 3 && Set(first + second).count == 6)
        let bytes = try first.map { try Data(contentsOf: $0) }
        precondition(Set(bytes).count == 3)
        let files = try fm.contentsOfDirectory(atPath: dir.path)
        precondition(!files.contains { $0.hasPrefix(".donut-") })
        for url in first + second {
            let source = CGImageSourceCreateWithURL(url as CFURL, nil)!
            precondition(CGImageSourceCreateImageAtIndex(source, 0, nil) != nil)
        }
    }
}
