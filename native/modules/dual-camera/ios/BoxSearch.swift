import AVFoundation

/// Secondary search on the recorder's existing 1920x1080 centre copy.
/// Only one crop may be in flight. Never retain a camera buffer or wait on Core ML.
final class BoxSearch {
    private let queue = DispatchQueue(label: "sinker.velocity.box", qos: .userInitiated)
    private let gate = DispatchSemaphore(value: 1)
    private let handle: OpaquePointer
    private var points = [Double](repeating: 0, count: 64 * 5)
    // 'active' is only accessed from the camera output queue.
    private var active = false

    init?() {
        guard let state = sinker_box_new() else { return nil }
        handle = state
    }
    deinit { sinker_box_delete(handle) }

    func submit(_ crop: CMSampleBuffer, armed: Bool, fov: Double, publish: @escaping ([[Double]]) -> Void) {
        guard armed, fov > 0, fov < 180 else {
            if active {
                active = false
                queue.async { [self] in sinker_box_reset(handle) }
            }
            return
        }
        active = true
        guard gate.wait(timeout: .now()) == .success else { return }
        queue.async { [self] in
            defer { gate.signal() }
            let t = CMSampleBufferGetPresentationTimeStamp(crop).seconds
            guard t.isFinite, let image = CMSampleBufferGetImageBuffer(crop),
                  CVPixelBufferGetWidth(image) == 1920, CVPixelBufferGetHeight(image) == 1080,
                  CVPixelBufferGetPixelFormatType(image) == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                  CVPixelBufferLockBaseAddress(image, .readOnly) == kCVReturnSuccess else { return }
            defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
            guard let y = CVPixelBufferGetBaseAddressOfPlane(image, 0) else { return }
            let stride = CVPixelBufferGetBytesPerRowOfPlane(image, 0)
            let n = sinker_box_feed(handle, y.assumingMemoryBound(to: UInt8.self), stride * 1080,
                                    1920, 1080, Int32(stride), t, 960 / tan(fov * .pi / 360), &points, 64)
            guard n >= 10 else { return }
            var rows = [[Double]]()
            for i in 0..<Int(n) {
                let j = 5 * i
                rows.append([points[j], points[j+1]/1080, points[j+2]/1920, points[j+3]/1080, points[j+4]])
            }
            publish(rows)
        }
    }
}
