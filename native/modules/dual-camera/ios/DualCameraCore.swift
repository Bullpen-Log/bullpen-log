import AVFoundation
import simd
import UIKit
import UniformTypeIdentifiers

/// 구속 측정 카메라의 핵심 — mobile/ios/App/App/DualCameraPlugin.swift 의 '// MARK: - 카메라 둘' 부터 끝까지 그대로다(Capacitor 껍데기만 뺌).
/// 바깥(Expo 모듈 · 미리보기 뷰)은 DualCameraModule.swift. Capacitor 앱이 나가는 동안 둘 다 쓰이니 고칠 때는 두 파일을 같이 고친다 —
/// 통합 시험 [13] 이 두 구간이 글자까지 같은지 본다. Expo 판이 나가 mobile/ 을 지우면 이 파일만 남는다.

// MARK: - 카메라 둘

struct DualCameraError: Error {
    let code: String
    let message: String

    static func unsupported(_ why: String) -> DualCameraError {
        DualCameraError(code: "unsupported-\(why)", message: "이 아이폰에서는 앱 카메라를 이렇게 켤 수 없어요.")
    }
}

final class DualPreviewView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    // swiftlint:disable:next force_cast
    var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}

/// 잘라 낸 클립 하나
struct DualClip {
    let path: String
    /// 클립 안에서 던짐이 일어난 시각(초)
    let eventSec: Double
    let durationSec: Double
    let bytes: Int
    let fps: Int32
    /// 세로 화면 기준 너비 · 높이(픽셀)
    let width: Int
    let height: Int
    /// 긴 변 방향 화각(도) — 엔진의 '카메라 가로 화각'과 같은 뜻(videoFieldOfView, 손떨림 보정이 자른 만큼 좁힘)
    let fovDeg: Double
    /// 화각을 어디서 얻었나 — intrinsics(렌즈 값) · format(보정 없음) · estimate(보정이 자른 몫을 짐작)
    let fovSource: String
    let stabilized: Bool
    /// 클립에 실제로 담긴 장면 수 — 약속한 fps × 길이보다 적으면 캡처가 늦은 장면을 버린 것(2026-10-20: Debug 빌드에서 반을 버렸다)
    let frames: Int
    /**
     * 이 클립 구간의 학습 모델 후보(BallNetTrigger 가 장면 둘에 하나씩 낸 봉우리 — 알림 전후 모두, 2026-10-25 설계안 작업 B).
     * 줄 하나 = [클립 시각(초), x, y, d, 점수] — x · y 는 세운 화면 비율(0~1, 모델 입력 416×736 기준 = 클립 영상과 같은 방향: 가로 센서 장면을 시계 방향으로
     * 돌린 것), d 는 모델 크기 머리(화면 폭 비율 — 416px 입력의 거친 어림이라 지름으로 믿지 말고 안내로만, lib/velocity-engine/net-flight.ts).
     * 시각은 녹화 PTS 그대로라 클립 시작(cut.start)을 빼면 클립 시각이 된다. 모델이 없는 폰(BallNet 못 읽음)은 빈 배열.
     */
    let hits: [[Double]]
    var diameterPx51: [Double] = []
    var luma30: [[Any]] = []

    var json: [String: Any] {
        [
            "path": path, "eventSec": eventSec, "durationSec": durationSec, "bytes": bytes,
            "fps": Int(fps), "width": width, "height": height, "fovDeg": fovDeg,
            "fovSource": fovSource, "stabilized": stabilized,
            "frames": frames, "fpsActual": durationSec > 0 ? Double(frames) / durationSec : 0,
            "diameterPx51": diameterPx51,
            "hasLuma30": !luma30.isEmpty, "hits": hits, "hitsSchema": BallNetTrigger.hitsSchema, "hitsFrame": ["w": BallNetTrigger.inputW, "h": BallNetTrigger.inputH],
        ]
    }
}

final class DualCameraController: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    struct Config {
        var fps: Int32
        /// 되면 이 fps 로(같은 화면 · 같은 선명함의 모양이 낼 수 있을 때만) — 빠른 공의 끝 시각 오차를 반으로(엔진 2.4 B1, 120). 0 이면 fps 그대로
        var preferFps: Int32 = 0
        /// 일반 카메라의 짧은 변(720 · 1080 · 2160 …) — 사용자가 고른 화질. nil 이면 1080p 쪽에서 알아서
        var short: Int32?
        var wide28 = false
        var boxSearch = false
        var net: Bool
        var roi: CGRect
        var armed: Bool
        /// 일반 카메라의 줌(1 · 2) — 구속 엔진 2.0(거리 자)은 2배로 찍은 영상에 맞췄다(먼 공이 두 배 크기). 광각은 늘 1
        var zoom: Double = 1
        /// 광각도 같이 찍나 — false 면 일반 카메라 하나(AVCaptureSession, 모든 아이폰)
        var wide: Bool = true
        /// 초점 자리(장치 좌표 — 가로 센서 기준 0~1) · 먼 곳만 볼까
        var focusPoint = CGPoint(x: 0.5, y: 0.5)
        var focusFar = true
    }

    /// 한 카메라의 잡은 모양
    private struct Picked {
        let format: AVCaptureDevice.Format
        let fps: Int32
        let width: Int
        let height: Int
    }

    /// 광각도 같이면 AVCaptureMultiCamSession, 일반만이면 AVCaptureSession — start 가 정한다
    private(set) var session = AVCaptureSession()
    let trigger = MotionTrigger()
    /*
     * 학습 모델 공 알림(SPEC-detect D3) — 지금은 그림자: 'net' 알림을 시도 기록에만 남기고 재는 일은 MotionTrigger · 훑기 그대로(D4 에서 바꾼다).
     * 공 찾기 줄(triggerQueue)에서만 만지고, 켤 때 한 번 읽어 둔다(모델 읽기 50~100ms 가 첫 장면을 막지 않게). 못 읽으면 nil — 지금처럼만 돈다.
     */
    private var net: BallNetTrigger?
    private var usesWide28 = false
    private var centerInput: CenterRecorderInput?
    private var boxSearch: BoxSearch?
    var onBox: (([[Double]]) -> Void)?
    private var missingCenterFrames = 0
    private var netLoaded = false
    private var netWasArmed = false
    /// 이번 1초 동안 모델 알림에 든 시간 합(ms) — statLock
    private var netAcc = 0.0
    /*
     * 모델 알림 · 1초 통계를 콘솔에 — 정식 판(Release)도 맥에서 `devicectl … process launch --console … com.bullpenlog.app -netLog YES` 로 켰을 때만
     * (폰 시험 — SPEC-detect D3). 개발용 판은 늘.
     */
    private let netLog: Bool = {
        #if DEBUG
        return true
        #else
        return UserDefaults.standard.bool(forKey: "netLog")
        #endif
    }()
    /// 알림 — 시각 · 세기 · 종류('ball' · 'motion' · 'skip' = 발열로 쉰 움직임 · 'net' = 학습 모델) · 폰 발열 상태(ProcessInfo.ThermalState rawValue)
    var onThrow: ((Double, Double, String, Int) -> Void)?
    var onError: ((String) -> Void)?
    /// 실제로 받은 초당 장면 수 · 그 사이 버린 장면 수 — 1초마다. 약속한 60 과 달리 처리가 밀리면 장면을 버린다(구형 폰 · 개발용 빌드)
    /// 1초마다 — fps 받은 장면 수 · dropped 버린 수(그중 droppedLate 늦어서 · droppedBuffers 버퍼가 모자라서) · shutter 지금 셔터(초) ·
    /// iso(엔진 2.4 B1: 세션에 남긴다) · thermal 폰 열 상태(0~3) · feedMs 장면당 공 찾기 시간(ms) · feedSkipped 공 찾기가 밀려 건너뛴 장면 수 ·
    /// writerSkipped 인코더가 안 받아 클립에 빠진 장면 수 · writerResets 깨진 녹화기를 새로 연 횟수
    var onFps: (([String: Any]) -> Void)?
    private var fpsCount = 0
    private var fpsDropped = 0
    /*
     * 버린 까닭 — 늦음(FrameWasLate: 장면 콜백이 밀림)인지 버퍼 모자람(OutOfBuffers: 인코더 · 다른 일이 버퍼를 붙듦 — 화면 녹화가 인코더를 같이 쓸 때)인지
     * 가르면 다음 진단이 빨라진다(2026-10-20 — 개수만 세어 까닭을 몰랐다)
     */
    private var fpsDroppedLate = 0
    private var fpsDroppedBuffers = 0
    private var fpsSince = -1.0
    /// 이번 1초 동안 trigger.feed 에 든 시간 합(ms) · 공 찾기가 밀려 건너뛴 장면 수 — 공 찾기 줄(triggerQueue)에서 쓰고 카메라 줄에서 읽는다
    private let statLock = NSLock()
    private var feedAcc = 0.0
    private var feedSkipped = 0
    /*
     * 아이폰 화면 기록이 켜져 있나 — 화면 기록이 인코더를 같이 써 장면이 빠지고 공을 놓친다(2026-10-20 금윤호 실내: 기록을 켠 순간부터 버림이 늘었다).
     * UIKit 이라 메인에서만 읽힌다 — 통계를 보낼 때마다(1초) 메인에서 읽어 두고 다음 통계에 싣는다. statLock 으로 지킨다.
     */
    private var screenCaptured = false
    /*
     * 공 찾기(MotionTrigger.feed)는 카메라 장면 줄이 아니라 제 줄에서(2026-10-20). 전엔 장면 콜백 안에서 돌아, 공 찾기가 느리면(Debug 빌드 수십 ms ·
     * 뜨거운 폰) iOS 가 늦은 장면을 통째로 버렸고 그 장면은 녹화기에도 안 들어가 클립이 초당 25~30장이 됐다(10-20 세션 — 측정이 거의 안 됨).
     * 이제 녹화(append)는 늘 모든 장면을 받고, 공 찾기가 밀리면 그 장면의 공 찾기만 건너뛴다(feedSkipped 로 셈). 한 번에 하나만 돈다(triggerGate).
     */
    private let triggerQueue = DispatchQueue(label: "bullpen.dualcam.trigger", qos: .userInitiated)
    private let triggerGate = DispatchSemaphore(value: 1)
    /// 개발용 빌드의 현장 기록(LabRecorder, 30Mbps) · 화각 재기(fovProbe) — 켤 때 `-labRecord YES` · `-fovProbe YES`. 기본 끔(장면 줄을 무겁게 해서)
    private let labOn = UserDefaults.standard.bool(forKey: "labRecord")
    private let fovProbeOn = UserDefaults.standard.bool(forKey: "fovProbe")

    private let sessionQueue = DispatchQueue(label: "bullpen.dualcam.session")
    /// 장면 줄 — 녹화기에 넣는 일만 남겨 가볍다. 밀리면 장면이 버려지니 가장 높은 우선순위
    private let mainQueue = DispatchQueue(label: "bullpen.dualcam.main", qos: .userInteractive)
    private let wideQueue = DispatchQueue(label: "bullpen.dualcam.wide", qos: .userInitiated)
    private let clipQueue = DispatchQueue(label: "bullpen.dualcam.clip", qos: .userInitiated)
    private let mainOutput = AVCaptureVideoDataOutput()
    private let wideOutput = AVCaptureVideoDataOutput()
    private let mainRecorder = SegmentRecorder(bitrate: 14_000_000)
    #if DEBUG
    private let lab = LabRecorder()
    #endif
    private let wideRecorder = SegmentRecorder(bitrate: 8_000_000)
    private var main: Picked?
    private var wide: Picked?
    private var mainFov: Double = 0
    /// 형식의 화각(줌 전) — 줌을 바꾸면 mainFov 를 다시 셈한다
    private var formatFov: Double = 0
    private var previewConnection: AVCaptureConnection?
    /// 수동 초점(렌즈 자리 0~1) — 있으면 자동초점 · 잠금이 건드리지 않는다
    private var manualLens: Float?
    private var wideFov: Double = 0
    private var observers: [NSObjectProtocol] = []
    private var mainConnection: AVCaptureConnection?
    private var mainDevice: AVCaptureDevice?
    /// 렌즈 값(intrinsics)으로 구한 일반 카메라의 긴 변 화각 — 안 오면 nil
    private var intrinsicFov: Double?
    private var intrinsicFrames = 0
    private let fovLock = NSLock()
    /// 렌즈 보정용 장면을 기다리는 부름 — 다음 장면에서 풀어 준다
    private var snapshotWaiters: [(short: Int, done: ([String: Any]?) -> Void)] = []
    private let snapshotLock = NSLock()

    /// 표준 손떨림 보정이 잘라 내는 배율(긴 변 tan) — 애플은 밝히지 않아 폰마다 잰다: 개발용 앱이 멈춘 장면을 보정 켬 · 끔으로 찍고
    /// (fovProbe) 맥의 scripts/velocity-lab/fov-crop.mjs 가 두 장의 배율을 잰다(1080p · 2배, 기준 조건). 기종 이름은 utsname.
    /// 15 Pro Max(iPhone16,2) 2026-10-08: 1.096(상관 0.998).
    static let STAB_CROP_MEASURED: [String: Double] = ["iPhone16,2": 1.096]
    /// 안 잰 폰 — 화각이 약 10% 준다고 알려져 있다(VisionCamera 문서, 15 Pro Max 잰 값과 0.4% 차이). 'estimate' 라 엔진이 ± 를 넓힌다.
    static let STAB_CROP_GUESS = 1.1
    static let model: String = {
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
    }()
    /// 이 폰의 보정 배율과 잰 값인가
    static let stabCrop: (factor: Double, measured: Bool) = STAB_CROP_MEASURED[model].map { ($0, true) } ?? (STAB_CROP_GUESS, false)

    /// 이 아이폰이 일반 + 광각을 함께 켤 수 있나 — 되면 일반 카메라로 고를 수 있는 화질(16:9)과 그 최고 fps 도 싣는다.
    /// 측정 카메라는 30fps 이하를 쓰지 않는다(사용자 규칙 2026-10-03) — 함께 켤 때 60fps 를 못 내는 아이폰은 '안 됨'(fps).
    /// single 은 일반 카메라 하나로 1080p 쪽 60fps 를 낼 수 있나(앱 카메라로 재기 — 광각과 상관없이).
    static func probe() -> [String: Any] {
        let (mainDevice, wideDevice) = devices()
        let single = mainDevice.map { device in
            device.formats.contains { format in
                let d = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
                let fps = format.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0
                return d.width >= 1280 && d.width <= 1920 && fps >= Double(MIN_MEASURE_FPS)
                    && pixelFormats.contains(CMFormatDescriptionGetMediaSubType(format.formatDescription))
            }
        } ?? false
        guard AVCaptureMultiCamSession.isMultiCamSupported else {
            return ["supported": false, "reason": "multicam", "single": single]
        }
        guard let mainDevice, let wideDevice else {
            return ["supported": false, "reason": "no-ultrawide", "single": single]
        }
        guard pairSupported(mainDevice, wideDevice) else {
            return ["supported": false, "reason": "pair", "single": single]
        }
        let list = modes(mainDevice)
        guard list.contains(where: { ($0["maxFps"] as? Int ?? 0) >= Int(MIN_MEASURE_FPS) }) else {
            return ["supported": false, "reason": "fps", "single": single]
        }
        return ["supported": true, "modes": list, "single": single]
    }

    /// 측정 카메라의 가장 낮은 fps — 이보다 낮으면 켜지 않는다(59.94 를 받게 59)
    static let MIN_MEASURE_FPS: Int32 = 59

    private static let pixelFormats: Set<FourCharCode> = [
        kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
        kCVPixelFormatType_420YpCbCr8BiPlanarFullRange,
    ]

    /// 함께 켤 수 있는 16:9 모양을 짧은 변마다 하나씩 — [{ short, long, maxFps }], 짧은 변 순
    static func modes(_ device: AVCaptureDevice) -> [[String: Any]] {
        var best: [Int32: (long: Int32, fps: Double)] = [:]
        for format in device.formats {
            guard format.isMultiCamSupported,
                  pixelFormats.contains(CMFormatDescriptionGetMediaSubType(format.formatDescription))
            else { continue }
            let d = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
            guard d.width >= 1280, Int(d.width) * 9 == Int(d.height) * 16 else { continue }
            let fps = format.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0
            if fps > (best[d.height]?.fps ?? 0) { best[d.height] = (d.width, fps) }
        }
        return best.keys.sorted().map { short in
            ["short": Int(short), "long": Int(best[short]!.long), "maxFps": Int(best[short]!.fps.rounded(.down))]
        }
    }

    static func devices() -> (AVCaptureDevice?, AVCaptureDevice?) {
        (
            AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
            AVCaptureDevice.default(.builtInUltraWideCamera, for: .video, position: .back)
        )
    }

    static func pairSupported(_ a: AVCaptureDevice, _ b: AVCaptureDevice) -> Bool {
        let discovery = AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInWideAngleCamera, .builtInUltraWideCamera],
            mediaType: .video,
            position: .back
        )
        return discovery.supportedMultiCamDeviceSets.contains { $0.contains(a) && $0.contains(b) }
    }

    func start(
        config: Config,
        attach: @escaping (DualPreviewView) -> Void,
        completion: @escaping (Result<[String: Any], DualCameraError>) -> Void
    ) {
        usesWide28 = config.wide28
        centerInput = config.wide28 ? CenterRecorderInput() : nil
        boxSearch = config.boxSearch && config.wide28 && !config.wide && config.short == 2160 &&
            config.zoom == 1 && config.fps == 60 ? BoxSearch() : nil
        trigger.update(armed: config.armed, roi: config.roi)
        triggerQueue.async { [self] in
            if !netLoaded {
                net = BallNetTrigger.bundled()
                netLoaded = true
                if netLog { print("[net] model \(net == nil ? "못 읽음" : "읽음")") }
            }
            net?.wideTracker = config.wide28 && !config.wide && config.short == 2160 && config.zoom == 1 && config.fps == 60 ? WideTracker() : nil
        }
        /* 광각도 같이면 두 카메라 세션 — 못 하는 아이폰은 configure 가 '안 됨'(multicam)으로 끝낸다 */
        session = config.wide && AVCaptureMultiCamSession.isMultiCamSupported
            ? AVCaptureMultiCamSession() : AVCaptureSession()
        DispatchQueue.main.async {
            let view = DualPreviewView()
            view.backgroundColor = .black
            view.previewLayer.videoGravity = .resizeAspectFill
            view.previewLayer.setSessionWithNoConnection(self.session)
            attach(view)
            let layer = view.previewLayer
            self.sessionQueue.async {
                do {
                    let info = try self.configure(config: config, previewLayer: layer)
                    self.observe()
                    self.session.startRunning()
                    completion(.success(info))
                } catch let error as DualCameraError {
                    completion(.failure(error))
                } catch {
                    completion(.failure(DualCameraError(code: "start", message: "카메라를 켜지 못했어요. \(error.localizedDescription)")))
                }
            }
        }
    }

    func stop() {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers.removeAll()
        /* 장면을 기다리던 부름은 빈손으로 풀어 준다(카메라가 꺼지면 다음 장면이 안 온다) */
        snapshotLock.lock()
        let waiters = snapshotWaiters
        snapshotWaiters.removeAll()
        snapshotLock.unlock()
        waiters.forEach { $0.done(nil) }
        /* 셔터 상한을 되돌린다 — 카메라 앱 등 다른 데가 영향을 받지 않게(apply 에서 걸었다) */
        if let d = mainDevice, (try? d.lockForConfiguration()) != nil {
            d.activeMaxExposureDuration = .invalid
            d.unlockForConfiguration()
        }
        sessionQueue.async {
            if self.session.isRunning { self.session.stopRunning() }
            self.mainQueue.async {
                self.mainRecorder.finish()
                #if DEBUG
                self.lab.finish()
                #endif
            }
            self.wideQueue.async { self.wideRecorder.finish() }
        }
    }

    private func observe() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(
            forName: .AVCaptureSessionRuntimeError, object: session, queue: nil
        ) { [weak self] note in
            let error = note.userInfo?[AVCaptureSessionErrorKey] as? NSError
            self?.onError?("카메라가 멈췄어요. \(error?.localizedDescription ?? "")")
        })
        observers.append(center.addObserver(
            forName: .AVCaptureSessionWasInterrupted, object: session, queue: nil
        ) { [weak self] _ in
            self?.onError?("다른 앱이나 화면이 카메라를 쓰고 있어요.")
        })
    }

    private func configure(config: Config, previewLayer: AVCaptureVideoPreviewLayer) throws -> [String: Any] {
        let multi = session as? AVCaptureMultiCamSession
        if config.wide, multi == nil { throw DualCameraError.unsupported("multicam") }
        let (mainDevice, wideFound) = DualCameraController.devices()
        guard let mainDevice else { throw DualCameraError.unsupported("camera") }
        var wideDevice: AVCaptureDevice?
        if config.wide {
            guard let wideFound else { throw DualCameraError.unsupported("no-ultrawide") }
            guard DualCameraController.pairSupported(mainDevice, wideFound) else { throw DualCameraError.unsupported("pair") }
            wideDevice = wideFound
        }

        session.beginConfiguration()
        defer { session.commitConfiguration() }
        /* 한 카메라 세션은 기기의 activeFormat 을 따르게(기본 preset 이면 켤 때 화질을 덮는다) */
        if multi == nil, session.canSetSessionPreset(.inputPriority) { session.sessionPreset = .inputPriority }

        let mainInput = try AVCaptureDeviceInput(device: mainDevice)
        guard session.canAddInput(mainInput) else { throw DualCameraError.unsupported("inputs") }
        session.addInputWithNoConnections(mainInput)
        var wideInput: AVCaptureDeviceInput?
        if let wideDevice {
            let input = try AVCaptureDeviceInput(device: wideDevice)
            guard session.canAddInput(input) else { throw DualCameraError.unsupported("inputs") }
            session.addInputWithNoConnections(input)
            wideInput = input
        }

        for output in wideDevice == nil ? [mainOutput] : [mainOutput, wideOutput] {
            output.videoSettings = [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
            ]
            output.alwaysDiscardsLateVideoFrames = true
            guard session.canAddOutput(output) else { throw DualCameraError.unsupported("outputs") }
            session.addOutputWithNoConnections(output)
        }
        mainOutput.setSampleBufferDelegate(self, queue: mainQueue)
        if wideDevice != nil { wideOutput.setSampleBufferDelegate(self, queue: wideQueue) }

        guard let mainPort = mainInput.ports(for: .video, sourceDeviceType: mainDevice.deviceType, sourceDevicePosition: .back).first
        else { throw DualCameraError.unsupported("ports") }
        let mainConnection = AVCaptureConnection(inputPorts: [mainPort], output: mainOutput)
        guard session.canAddConnection(mainConnection) else { throw DualCameraError.unsupported("connections") }
        session.addConnection(mainConnection)
        if let wideDevice, let wideInput {
            guard let widePort = wideInput.ports(for: .video, sourceDeviceType: wideDevice.deviceType, sourceDevicePosition: .back).first
            else { throw DualCameraError.unsupported("ports") }
            let wideConnection = AVCaptureConnection(inputPorts: [widePort], output: wideOutput)
            guard session.canAddConnection(wideConnection) else { throw DualCameraError.unsupported("connections") }
            session.addConnection(wideConnection)
            /* 광각은 보기용 — 손떨림 보정 없이(두 카메라의 하드웨어 몫을 아낀다) */
            if wideConnection.isVideoStabilizationSupported { wideConnection.preferredVideoStabilizationMode = .off }
        }
        let previewConnection = AVCaptureConnection(inputPort: mainPort, videoPreviewLayer: previewLayer)
        self.previewConnection = previewConnection
        let hasPreview = session.canAddConnection(previewConnection)
        if hasPreview {
            session.addConnection(previewConnection)
            DualCameraController.portrait(previewConnection)
        }

        /*
         * 일반은 1080p 60(사이트가 늘 청한다), 광각도 같게 시도한다. 두 카메라의 하드웨어 몫이 넘치면 광각부터 낮춘다
         * (30fps → 가장 작은 화면 30fps). 그래도 넘치면 일반의 화면을 줄이되 fps 는 지킨다 — 측정 카메라는 30fps 이하를
         * 쓰지 않는다(사용자 규칙 2026-10-03). 그래도 안 되면 '안 됨'(cost)으로 끝내고, 사이트가 일반 카메라만으로 다시 켠다.
         */
        let isMulti = multi != nil
        var mainPick = try DualCameraController.pick(
            mainDevice, fps: config.fps, short: config.short, multi: isMulti, zoom: config.zoom, prefer: config.preferFps
        )
        /*
         * 자동(고른 화질 없음)이면 60fps 를 못 낼 때 '안 됨' — 사이트가 웹 카메라로 잰다. 화질을 정해 청했으면 60fps 아래도
         * 켠다 — 화면이 주황으로 경고한다(사용자 2026-10-04: "경고는 띄우되 막지는 않게").
         */
        if config.wide28 {
            guard !isMulti, config.zoom == 1, mainPick.width == 3840, mainPick.height == 2160,
                  mainPick.fps == 60 else { throw DualCameraError.unsupported("fps") }
        }
        if config.short == nil {
            guard mainPick.fps >= DualCameraController.MIN_MEASURE_FPS else { throw DualCameraError.unsupported("fps") }
        }
        try DualCameraController.apply(mainDevice, mainPick, zoom: config.zoom)
        var widePick: Picked?
        if let wideDevice, let multi {
            var pick = try DualCameraController.pick(wideDevice, fps: config.fps, multi: true)
            try DualCameraController.apply(wideDevice, pick)
            if multi.hardwareCost > 1.0 {
                pick = try DualCameraController.pick(wideDevice, fps: 30, multi: true)
                try DualCameraController.apply(wideDevice, pick)
            }
            if multi.hardwareCost > 1.0 {
                pick = try DualCameraController.pick(wideDevice, fps: 30, smallest: true, multi: true)
                try DualCameraController.apply(wideDevice, pick)
            }
            /*
             * 일반 카메라의 화면 줄이기는 자동일 때만 — 화질을 정해 청했으면 몰래 줄이지 않고 '안 됨'(cost)으로 끝낸다(2026-10-04).
             */
            if multi.hardwareCost > 1.0, config.short == nil {
                let smaller = try DualCameraController.pick(
                    mainDevice, fps: mainPick.fps, smallest: true, multi: true, zoom: config.zoom
                )
                if smaller.fps >= DualCameraController.MIN_MEASURE_FPS {
                    mainPick = smaller
                    try DualCameraController.apply(mainDevice, mainPick, zoom: config.zoom)
                }
            }
            guard multi.hardwareCost <= 1.0 else { throw DualCameraError.unsupported("cost") }
            widePick = pick
        }

        /*
         * 손떨림 보정(표준) — 손에 든 폰 · 바람에 흔들리는 삼각대(2026-10-08 사용자: "떨림 보조기능을 활성화"). 형식을 정한 뒤에
         * 건다(되는지는 형식에 달렸다). 미리보기도 같게 걸어 뷰파인더 · 존이 녹화되는 장면과 같은 자리를 보이게 한다.
         * 보정은 가장자리를 잘라 화각이 좁아진다 — 렌즈 값(intrinsics)을 받을 수 있으면 장면마다 실려 오는 그 값으로 화각을 잰다.
         */
        // 4K tripod trial: do not reuse the stabilization crop measured at 1080p 2x.
        let stabilized = mainConnection.isVideoStabilizationSupported && !config.wide28
        if config.wide28 {
            if mainConnection.isVideoStabilizationSupported { mainConnection.preferredVideoStabilizationMode = .off }
            if hasPreview, previewConnection.isVideoStabilizationSupported { previewConnection.preferredVideoStabilizationMode = .off }
        }
        if stabilized {
            mainConnection.preferredVideoStabilizationMode = .standard
            if hasPreview, previewConnection.isVideoStabilizationSupported {
                previewConnection.preferredVideoStabilizationMode = .standard
            }
        }
        if mainConnection.isCameraIntrinsicMatrixDeliverySupported {
            mainConnection.isCameraIntrinsicMatrixDeliveryEnabled = true
        }
        self.mainConnection = mainConnection
        self.mainDevice = mainDevice
        focusPoint = config.focusPoint
        focusFar = config.focusFar
        focusOnce = config.armed
        try mainDevice.lockForConfiguration()
        DualCameraController.focus(mainDevice, at: focusPoint, far: focusFar, once: focusOnce)
        mainDevice.unlockForConfiguration()

        #if DEBUG
        DualCameraController.logFormats(mainDevice, picked: mainPick.format)
        #endif
        main = mainPick
        wide = widePick
        /* 줌을 걸었으면 화각은 그만큼 좁다(가운데를 잘라 키움) — tan(화각/2) 이 줌의 역수로 */
        let zoomed = Double(mainDevice.videoZoomFactor)
        formatFov = Double(mainPick.format.videoFieldOfView)
        mainFov = DualCameraController.narrow(formatFov, by: zoomed)
        wideFov = widePick.map { Double($0.format.videoFieldOfView) } ?? 0
        /* 센서는 가로로 찍는다 — 영상 파일에 '세로로 돌려 보기' 표시만 달아 세로 영상이 되게(픽셀은 안 돌린다) */
        let rotate = CGAffineTransform(rotationAngle: .pi / 2)
        mainRecorder.configure(width: usesWide28 ? 1920 : mainPick.width, height: usesWide28 ? 1080 : mainPick.height, fps: mainPick.fps, transform: rotate)
        #if DEBUG
        lab.configure(
            width: mainPick.width, height: mainPick.height, fps: mainPick.fps, transform: rotate,
            info: ["format": String(describing: mainPick.format), "zoom": config.zoom, "fovDeg": mainFov, "net": config.net]
        )
        #endif
        if let widePick {
            wideRecorder.configure(width: widePick.width, height: widePick.height, fps: widePick.fps, transform: rotate)
        }

        return [
            "mainFps": Int(mainPick.fps), "wideFps": Int(widePick?.fps ?? 0),
            "mainWidth": mainPick.height, "mainHeight": mainPick.width,
            "wideWidth": widePick?.height ?? 0, "wideHeight": widePick?.width ?? 0,
            "mainFovDeg": stabilized ? DualCameraController.narrow(mainFov, by: DualCameraController.stabCrop.factor) : mainFov,
            "wideFovDeg": wideFov,
            "hardwareCost": Double(multi?.hardwareCost ?? 0),
            /*
             * 어떤 빌드인가(2026-10-20) — Debug(최적화 없는 Swift, `expo run:ios` 기본값)는 공 찾기가 장면마다 수십 ms 라 캡처가 장면을
             * 반이나 버려 측정이 안 됐다. 화면 알약 'DEBUG' · 관리자 진단이 보인다. Release 아카이브(GitHub ios-native.yml)는 false
             */
            "debugBuild": DualCameraController.debugBuild,
            "appVersion": (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "",
            "appBuild": (Bundle.main.infoDictionary?["CFBundleVersion"] as? String) ?? "",
            /* 클립에 싣는 모델 후보(DualClip.hits)의 약속 판 — 앱이 시도 기록 versions.module 에 적는다(2026-10-25 설계안 작업 B) */
            "hitsSchema": BallNetTrigger.hitsSchema,
            "stabilization": stabilized ? "standard" : "off",
            /*
             * 기준 조건(모든 사용자 같게 — 2026-10-08 사용자: "폰 기종에 상관없이 일관성 있게") — 1080p · 60fps · 2배가 진짜 줌 · 손떨림
             * 보정. 못 맞춰도 막지 않고 사이트가 알린다(몰래 낮추지 않는다).
             */
            "standard": [
                "resolution": mainPick.width == 1920 && mainPick.height == 1080,
                "fps": mainPick.fps >= DualCameraController.MIN_MEASURE_FPS,
                "zoom": DualCameraController.nativeAt(mainPick.format, zoom: zoomed),
                "stabilization": stabilized,
            ],
        ]
    }

    /// Debug(최적화 없는 Swift) 빌드인가 — `expo run:ios --device` 기본값. Release 아카이브는 false
    static var debugBuild: Bool {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }

    /// 이 줌에서 화면을 늘리지 않나(진짜 해상도) — 늘리기 시작 배율이 그보다 크거나(3% 안), 진짜 줌 목록에 있으면
    static func nativeAt(_ format: AVCaptureDevice.Format, zoom: Double) -> Bool {
        guard zoom > 1.001 else { return true }
        if Double(format.videoZoomFactorUpscaleThreshold) > zoom - 0.1 { return true }
        if #available(iOS 16.0, *) {
            return format.secondaryNativeResolutionZoomFactors.contains { abs(Double($0) - zoom) < 0.05 }
        }
        return false
    }

    /// 화각(도)을 배율만큼 좁힌 값 — 가운데를 잘라 키우면 tan(화각/2) 이 배율의 역수로 준다
    static func narrow(_ fovDeg: Double, by factor: Double) -> Double {
        guard factor > 1.001 else { return fovDeg }
        return 2 * atan(tan(fovDeg * .pi / 360) / factor) * 180 / .pi
    }

    /// 클립에 실을 일반 카메라의 화각과 그 출처. 렌즈 값이 손떨림 보정이 자른 몫까지 셈한 것 같으면(자르기 전보다 좁다) 그것,
    /// 보정이 꺼져 있으면 형식의 화각, 아니면 자른 몫(stabCrop — 이 폰에서 잰 값이거나 짐작)만큼 좁힌 값.
    private func clipFov() -> (deg: Double, source: String, stabilized: Bool) {
        let stabilized = (mainConnection?.activeVideoStabilizationMode ?? .off) != .off
        fovLock.lock()
        let measured = intrinsicFov
        fovLock.unlock()
        if let measured {
            let ratio = tan(measured * .pi / 360) / tan(mainFov * .pi / 360)
            /* 줌을 빼먹은 값(2배 넓음) · 보정 중인데 자르기 전과 같은 값은 버린다 */
            if ratio > 0.6, ratio < (stabilized ? 0.98 : 1.03) { return (measured, "intrinsics", stabilized) }
        }
        if !stabilized { return (mainFov, "format", false) }
        let crop = DualCameraController.stabCrop
        return (DualCameraController.narrow(mainFov, by: crop.factor), crop.measured ? "measured" : "estimate", true)
    }

    /// 켤 수 있는 모양(두 카메라면 함께 켤 수 있는 것) 중 8비트(HDR 아님), 바라는 fps 를 낼 수 있는 것.
    /// short 를 주면 그 짧은 변의 16:9 모양 중에서(사용자가 고른 화질), 아니면 1080p 쪽(긴 변 1280~1920)에서 가장 큰 것.
    /// smallest 면 가장 작은 화면(두 카메라의 하드웨어 몫을 줄일 때).
    private static func pick(
        _ device: AVCaptureDevice, fps: Int32, short: Int32? = nil, smallest: Bool = false, multi: Bool, zoom: Double = 1,
        prefer: Int32 = 0
    ) throws -> Picked {
        let all: [(AVCaptureDevice.Format, Int32, Int32, Double)] = device.formats.compactMap { format in
            guard !multi || format.isMultiCamSupported,
                  pixelFormats.contains(CMFormatDescriptionGetMediaSubType(format.formatDescription))
            else { return nil }
            let d = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
            guard d.width >= 1280 else { return nil }
            let maxFps = format.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0
            return (format, d.width, d.height, maxFps)
        }
        /* 16:9 만 — 1920×1440(4:3) 같은 모양이 넓이로 1080p 를 이기지 않게 */
        let sized = all.filter { c in
            guard Int(c.1) * 9 == Int(c.2) * 16 else { return false }
            if let short { return c.2 == short }
            return smallest || c.1 <= 1920
        }
        /* 고른 화질이 없으면(다른 아이폰에서 고른 설정) 1080p 쪽으로 */
        let candidates = sized.isEmpty ? all.filter { $0.1 <= 1920 } : sized
        /* fps 를 채우는 것 중 가장 큰(smallest 면 가장 작은) 화면 → 없으면 fps 가 가장 높은 것 */
        let enough = candidates.filter { $0.3 >= Double(fps) - 0.5 }
        let area = { (c: (AVCaptureDevice.Format, Int32, Int32, Double)) in Int(c.1) * Int(c.2) }
        /*
         * 줌(2배)을 걸어도 화면을 늘리지 않는 모양을 먼저 — 센서를 넓게 읽는 모양이면 가운데를 잘라도 1080 픽셀이 다 찬다. 늘리는
         * 모양이면 2배에서 화면이 뭉개져 뿌옇게 보인다(2026-10-08 사용자). 같은 크기 모양이 여럿이라 크기만 보면 아무것이나 걸렸다.
         */
        let sharp = { (c: (AVCaptureDevice.Format, Int32, Int32, Double)) -> Double in
            guard zoom > 1.001 else { return 0 }
            /* 1.94 처럼 2 에 조금 못 미쳐도 늘리는 몫은 3% 라 진짜로 본다 */
            if Double(c.0.videoZoomFactorUpscaleThreshold) > zoom - 0.1 { return 2 }
            if #available(iOS 16.0, *),
               c.0.secondaryNativeResolutionZoomFactors.contains(where: { abs(Double($0) - zoom) < 0.01 }) {
                return 1
            }
            return 0
        }
        /*
         * 넓이(1080p)가 먼저 — 그 안에서 2배가 진짜인 것 → 센서를 묶어 읽지 않는 것 → 늘리기 시작 배율이 큰 것. 예전에는 '2배가
         * 진짜인가'를 넓이보다 먼저 봐서 720p 가 1080p 를 이길 수 있었다.
         */
        let best = (enough.isEmpty ? candidates : enough).max { a, b in
            if enough.isEmpty { return a.3 < b.3 }
            if area(a) != area(b) { return smallest ? area(a) > area(b) : area(a) < area(b) }
            if sharp(a) != sharp(b) { return sharp(a) < sharp(b) }
            if a.0.isVideoBinned != b.0.isVideoBinned { return a.0.isVideoBinned }
            return a.0.videoZoomFactorUpscaleThreshold < b.0.videoZoomFactorUpscaleThreshold
        }
        guard let best else { throw DualCameraError.unsupported("format") }
        /*
         * 바라는 fps(prefer, 120)가 있으면 — 같은 넓이 · 같은 선명함(진짜 2배) · 같은 묶음 읽기인 모양 가운데 그 fps 를 내는 것이 있을 때만
         * 그것으로(엔진 2.4 B1). 없으면 고른 모양 · 청한 fps 그대로 — 화질을 몰래 낮추지 않는다.
         */
        var chosen = best
        var want = Double(fps)
        if prefer > fps {
            let pool = enough.isEmpty ? candidates : enough
            let same = pool.filter {
                area($0) == area(best) && sharp($0) == sharp(best) && $0.0.isVideoBinned == best.0.isVideoBinned
                    && $0.3 >= Double(prefer) - 0.5
            }
            if let hi = same.max(by: { $0.3 < $1.3 }) {
                chosen = hi
                want = Double(prefer)
            }
        }
        let actual = Int32(min(want, chosen.3).rounded(.down))
        return Picked(format: chosen.0, fps: max(1, actual), width: Int(chosen.1), height: Int(chosen.2))
    }

    private static func apply(_ device: AVCaptureDevice, _ pick: Picked, zoom: Double = 1) throws {
        try device.lockForConfiguration()
        defer { device.unlockForConfiguration() }
        device.activeFormat = pick.format
        let duration = CMTime(value: 1, timescale: pick.fps)
        device.activeVideoMinFrameDuration = duration
        device.activeVideoMaxFrameDuration = duration
        let want = CGFloat(max(1, min(zoom, Double(pick.format.videoMaxZoomFactor))))
        if device.videoZoomFactor != want { device.videoZoomFactor = want }
        if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
        /*
         * 셔터 상한(ISO 는 자동) — 빠른 공이 번지지 않게(엔진 2.4 B1 은 1/500). 자동 노출은 어두우면 셔터를 1/60 까지 늘려 40m/s 공이
         * 한 장면에 공 두세 개 길이로 번졌다. 2026-10-21 부터 1/2000 에서 시작해 어두우면 한 단계씩 푼다(adaptShutter) — SmartScout 은
         * 1/6289 로 찍는다. 끌 때 되돌린다(stop).
         */
        if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
        setShutterCap(device, SHUTTER_CAPS[0])
    }

    /// 셔터 상한 단계(분모) — 밝으면 1/2000, ISO 가 끝까지 올라도 어둡거나 ISO 가 NOISY_ISO 를 넘으면 1/1000 · 1/500 으로 푼다
    static let SHUTTER_CAPS: [Int32] = [2000, 1000, 500]
    /*
     * 이 ISO 를 넘으면 잡음 지우기가 공 가장자리를 뭉갠다 — 10-21 밤 밝은 실내에서 1/2000 이 ISO 2,700~4,500 이라 화질 · 초점이 나빠 보였다
     * (예전 규칙은 ISO 가 끝까지 올라야 풀어 실내에선 한 번도 안 풀렸다). ponytail: 15 Pro Max 눈대중, 기종마다 다르면 모양별로.
     */
    static let NOISY_ISO: Float = 1600

    /// 셔터 상한을 1/den 초로(그 모양이 허락하는 범위 안) — 잠근 채로 부른다
    static func setShutterCap(_ device: AVCaptureDevice, _ den: Int32) {
        let lo = device.activeFormat.minExposureDuration
        let hi = device.activeFormat.maxExposureDuration
        if lo.isValid, hi.isValid, CMTimeCompare(hi, lo) > 0 {
            device.activeMaxExposureDuration = CMTimeMaximum(lo, CMTimeMinimum(CMTime(value: 1, timescale: den), hi))
        }
    }

    private var shutterStep = 0
    private var darkSec = 0
    private var brightSec = 0

    /*
     * 1초마다 — 상한에 막혀 어둡게 찍히거나(노출이 목표보다 0.6EV 넘게 모자라고 ISO 가 그 모양 끝의 90% 넘게 올라감) ISO 가 NOISY_ISO 를
     * 넘으면 2초 이어질 때 한 단계 풀고, 밝으면(ISO 가 끝의 35% 밑이고 NOISY_ISO 의 40% 밑) 3초 이어질 때 한 단계 조인다. 조이면 ISO 가 두 배가
     * 돼도 끝의 70% · NOISY_ISO 의 80% 라 다시 풀리지 않는다(오락가락하지 않게).
     */
    private func adaptShutter() {
        guard let d = mainDevice else { return }
        let maxISO = d.activeFormat.maxISO
        guard maxISO > 0 else { return }
        if (d.exposureTargetOffset < -0.6 && d.iso >= maxISO * 0.9) || d.iso > Self.NOISY_ISO {
            darkSec += 1
            brightSec = 0
        } else if d.iso <= min(maxISO * 0.35, Self.NOISY_ISO * 0.4) {
            brightSec += 1
            darkSec = 0
        } else {
            darkSec = 0
            brightSec = 0
        }
        var next = shutterStep
        if darkSec >= 2, shutterStep < Self.SHUTTER_CAPS.count - 1 { next += 1 }
        if brightSec >= 3, shutterStep > 0 { next -= 1 }
        guard next != shutterStep, (try? d.lockForConfiguration()) != nil else { return }
        Self.setShutterCap(d, Self.SHUTTER_CAPS[next])
        d.unlockForConfiguration()
        shutterStep = next
        darkSec = 0
        brightSec = 0
    }

    /*
     * 초점 — 스트라이크 존(먼 곳)에 맞춘다. 준비하는 동안은 계속 맞추고(폰을 옮겨도 따라온다), 측정을 시작하면(armed) 그 자리에서 한
     * 번 맞춘 뒤 잠근다(.autoFocus 는 맞춘 뒤 저절로 locked) — 던질 때 투수 몸이 앞을 지나가도 렌즈가 그쪽으로 끌려가지 않게.
     * far 면 먼 곳만 본다(autoFocusRangeRestriction) — 눈앞의 그물코 · 투수 몸에 맞지 않게.
     *
     * 예전에는 네트 있음이면 렌즈를 1.0(가장 먼 끝)에 고정했다. 그 자리는 무한대보다 멀어 화면이 통째로 뿌옇게 나왔다
     * (2026-10-08 사용자: "초점이 안 맞아서 뿌옇게"). 네트 없음은 계속 맞추기라 던지는 순간 투수에게 초점이 끌려갔다.
     */
    private var focusPoint = CGPoint(x: 0.5, y: 0.5)
    private var focusFar = true
    private var focusOnce = false

    /// 초점을 다시 건다 — point(장치 좌표, nil 이면 그대로) · far · once(잠그기). 세션 줄에서
    func refocus(point: CGPoint? = nil, far: Bool? = nil, once: Bool? = nil) {
        sessionQueue.async {
            if let point { self.focusPoint = point }
            if let far { self.focusFar = far }
            if let once { self.focusOnce = once }
            guard let device = self.mainDevice, self.manualLens == nil else { return }
            do { try device.lockForConfiguration() } catch { return }
            defer { device.unlockForConfiguration() }
            DualCameraController.focus(device, at: self.focusPoint, far: self.focusFar, once: self.focusOnce)
        }
    }

    func diag(_ done: @escaping ([String: Any]) -> Void) {
        sessionQueue.async { done(self.diagNow()) }
    }

    /// 세션 줄에서
    private func diagNow() -> [String: Any] {
        guard let device = mainDevice else { return [:] }
        let format = device.activeFormat
        var native: [Double] = []
        if #available(iOS 16.0, *) { native = format.secondaryNativeResolutionZoomFactors.map { Double($0) } }
        let fov = clipFov()
        let stab = mainConnection?.activeVideoStabilizationMode ?? .off
        return [
            "format": String(describing: format),
            "binned": format.isVideoBinned,
            "upscaleAt": Double(format.videoZoomFactorUpscaleThreshold),
            "nativeZooms": native,
            "zoom": Double(device.videoZoomFactor),
            "stabilization": stab == .off ? "off" : (stab == .standard ? "standard" : "on(\(stab.rawValue))"),
            "stabilizationSupported": mainConnection?.isVideoStabilizationSupported ?? false,
            "focusMode": device.focusMode == .locked ? "locked" : (device.focusMode == .autoFocus ? "auto" : "continuous"),
            "manualFocus": manualLens != nil,
            "lens": Double(device.lensPosition),
            "adjusting": device.isAdjustingFocus,
            "farOnly": device.autoFocusRangeRestriction == .far,
            "iso": Double(device.iso),
            "shutter": device.exposureDuration.seconds,
            "fovDeg": fov.deg,
            "fovSource": fov.source,
        ]
    }

    func tune(stabilization: Bool?, zoom: Double?, lens: Double?, autoFocus: Bool, done: @escaping ([String: Any]) -> Void) {
        sessionQueue.async {
            guard let device = self.mainDevice else {
                done([:])
                return
            }
            if let stabilization {
                let mode: AVCaptureVideoStabilizationMode = stabilization ? .standard : .off
                if let c = self.mainConnection, c.isVideoStabilizationSupported { c.preferredVideoStabilizationMode = mode }
                if let c = self.previewConnection, c.isVideoStabilizationSupported { c.preferredVideoStabilizationMode = mode }
            }
            if (try? device.lockForConfiguration()) != nil {
                if let zoom {
                    let z = CGFloat(max(1, min(zoom, Double(device.activeFormat.videoMaxZoomFactor))))
                    device.videoZoomFactor = z
                    self.mainFov = DualCameraController.narrow(self.formatFov, by: Double(z))
                }
                if let lens, device.isLockingFocusWithCustomLensPositionSupported {
                    let p = Float(min(1, max(0, lens)))
                    self.manualLens = p
                    device.setFocusModeLocked(lensPosition: p, completionHandler: nil)
                }
                if autoFocus {
                    self.manualLens = nil
                    DualCameraController.focus(device, at: self.focusPoint, far: self.focusFar, once: self.focusOnce)
                }
                device.unlockForConfiguration()
            }
            /* 렌즈 · 보정이 자리 잡을 틈 */
            self.sessionQueue.asyncAfter(deadline: .now() + 0.4) { done(self.diagNow()) }
        }
    }

    /// 잠금 안에서 부른다
    private static func focus(_ device: AVCaptureDevice, at point: CGPoint, far: Bool, once: Bool) {
        if device.isAutoFocusRangeRestrictionSupported { device.autoFocusRangeRestriction = far ? .far : .none }
        if device.isSmoothAutoFocusSupported { device.isSmoothAutoFocusEnabled = false }
        /* 초점 자리는 모드를 걸 때 쓰인다 — 자리를 먼저 */
        if device.isFocusPointOfInterestSupported {
            device.focusPointOfInterest = CGPoint(x: min(1, max(0, point.x)), y: min(1, max(0, point.y)))
        }
        if once, device.isFocusModeSupported(.autoFocus) {
            device.focusMode = .autoFocus
        } else if device.isFocusModeSupported(.continuousAutoFocus) {
            device.focusMode = .continuousAutoFocus
        }
    }

    private static func portrait(_ connection: AVCaptureConnection) {
        if #available(iOS 17.0, *) {
            if connection.isVideoRotationAngleSupported(90) { connection.videoRotationAngle = 90 }
        } else if connection.isVideoOrientationSupported {
            connection.videoOrientation = .portrait
        }
    }

    // MARK: 장면

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        if output === mainOutput {
            countFrame(CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds)
            #if DEBUG
            logState()
            #endif
            if let centerInput {
                if let crop = centerInput.copy(sampleBuffer) {
                    mainRecorder.append(crop)
                    boxSearch?.submit(crop, armed: trigger.isArmed, fov: Self.narrow(clipFov().deg, by: 2)) { [weak self] rows in
                        guard let self, self.trigger.isArmed else { return }
                        self.onBox?(rows)
                    }
                }
                else { missingCenterFrames += 1 }
            } else {
                mainRecorder.append(sampleBuffer)
            }
            #if DEBUG
            if labOn { lab.append(sampleBuffer, armed: trigger.isArmed) }
            #endif
            readIntrinsics(sampleBuffer)
            #if DEBUG
            if fovProbeOn { fovProbe(sampleBuffer) }
            #endif
            serveSnapshots(sampleBuffer)
            /* 공 찾기는 제 줄에서 — 아직 앞 장면을 찾는 중이면 이 장면은 건너뛴다(녹화는 이미 받았다) */
            if triggerGate.wait(timeout: .now()) == .success {
                triggerQueue.async { [self] in
                    defer { triggerGate.signal() }
                    detect(sampleBuffer)
                }
            } else {
                statLock.lock()
                feedSkipped += 1
                statLock.unlock()
            }
        } else if output === wideOutput {
            wideRecorder.append(sampleBuffer)
        }
    }

    /// 공 찾기 한 장면(triggerQueue) — MotionTrigger 는 제 잠금으로 update · quiet 를 받으니 다른 줄에서 불러도 된다
    private func detect(_ sampleBuffer: CMSampleBuffer) {
        let t = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
        if let d = mainDevice, d.isAdjustingFocus {
            /* 렌즈가 움직이는 동안은 화면 전체가 바뀐다 */
            trigger.quiet(until: t + 0.3)
        }
        let feedStart = CACurrentMediaTime()
        let hitNow = trigger.feed(sampleBuffer)
        let feedTook = (CACurrentMediaTime() - feedStart) * 1000
        statLock.lock()
        feedAcc += feedTook
        #if DEBUG
        feedMs += feedTook
        #endif
        statLock.unlock()
        #if DEBUG
        fakeThrow(t)
        #endif
        if let hit = hitNow {
                #if DEBUG
                print(String(format: "[cam] throw %@ at %.2f strength %.1f len %d area %.0f→%.0f pos %.0f,%.0f",
                             hit.kind, hit.atSec, hit.strength, hit.length, hit.areaFirst, hit.areaLast, hit.x, hit.y))
                #endif
                #if DEBUG
                lab.event(hit)
                #endif
                if hit.kind == "end" {
                    noteBallEnd(hit)
                } else {
                    /*
                     * 폰이 아주 뜨거울 때(critical)만 움직임으로 조용히 재 보는 일(영상 받기 · 계산)을 쉰다 — 쉰 것도 'skip' 으로 알려 시도 기록에
                     * 남긴다. 예전엔 '뜨거움(serious)'부터 쉬었는데, 한낮 밖에서 10분쯤 재면 그렇게 돼 움직임으로 잡던 공(10-16 첫 세션 6구 중 4구)이
                     * 통째로 사라졌다(2026-10-16 김민: 저장하고 이어서 재니 거의 안 잡힘).
                     */
                    let heat = ProcessInfo.processInfo.thermalState.rawValue
                    let skip = hit.kind == "motion" && heat >= ProcessInfo.ThermalState.critical.rawValue
                    onThrow?(hit.atSec, hit.strength, skip ? "skip" : hit.kind, heat)
                }
            }
        /* 학습 모델 알림 — 알아채기가 켜진 동안만(측정 단계), 켜질 때 지난 장면을 버린다 */
        if let net, trigger.isArmed {
            if !netWasArmed {
                net.reset()
                netWasArmed = true
            }
            let netStart = CACurrentMediaTime()
            let alert = net.feed(sampleBuffer)
            let netTook = (CACurrentMediaTime() - netStart) * 1000
            statLock.lock()
            netAcc += netTook
            statLock.unlock()
            if let a = alert {
                if netLog { print(String(format: "[net] alert at %.2f n %d score %.2f", a.atSec, a.n, a.first.score)) }
                onThrow?(a.atSec, Double(a.first.score), "net", ProcessInfo.processInfo.thermalState.rawValue)
            }
        } else {
            netWasArmed = false
        }
    }

    /// 렌즈 값(intrinsics) — 장면에 실려 오면 긴 변 화각으로 바꿔 둔다. 보정이 자리 잡은 뒤(15장째부터) 1.5초 안에 한 번
    private func readIntrinsics(_ buffer: CMSampleBuffer) {
        guard intrinsicFrames < 90 else { return }
        intrinsicFrames += 1
        guard intrinsicFrames > 15,
              let data = CMGetAttachment(buffer, key: kCMSampleBufferAttachmentKey_CameraIntrinsicMatrix, attachmentModeOut: nil) as? Data,
              data.count >= MemoryLayout<matrix_float3x3>.size,
              let pixels = CMSampleBufferGetImageBuffer(buffer)
        else { return }
        let fx = Double(data.withUnsafeBytes { $0.loadUnaligned(as: matrix_float3x3.self) }.columns.0.x)
        guard fx > 0 else { return }
        /* 장면은 가로(센서) — 너비가 긴 변 */
        let fov = 2 * atan(Double(CVPixelBufferGetWidth(pixels)) / 2 / fx) * 180 / .pi
        intrinsicFrames = 90
        fovLock.lock()
        intrinsicFov = fov
        fovLock.unlock()
    }

    #if DEBUG
    /// 개발용 빌드(맥에 폰을 연결해 깐 앱)에서만 — 일반 카메라의 1080p · 4K 60fps 형식 전부와 고른 것을 콘솔에
    static func logFormats(_ device: AVCaptureDevice, picked: AVCaptureDevice.Format) {
        for format in device.formats {
            let d = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
            let fps = format.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0
            guard Int(d.width) * 9 == Int(d.height) * 16, d.width >= 1920, fps >= 59 else { continue }
            var native: [CGFloat] = []
            if #available(iOS 16.0, *) { native = format.secondaryNativeResolutionZoomFactors }
            print("[cam] \(format === picked ? "PICK" : "    ") \(format) binned=\(format.isVideoBinned) up=\(format.videoZoomFactorUpscaleThreshold) native=\(native) stab=\(format.isVideoStabilizationModeSupported(.standard))")
        }
    }

    private var logFrame = 0
    private var logSince = 0.0
    private var feedMs = 0.0
    /// 2초마다 줌 · 초점 · 손떨림 · 노출 · 실제로 받은 fps · 장면당 공 찾기 시간
    private func logState() {
        logFrame += 1
        let now = CACurrentMediaTime()
        if logSince == 0 { logSince = now }
        guard now - logSince >= 2, let d = mainDevice else { return }
        let fps = Double(logFrame) / (now - logSince)
        statLock.lock()
        let ms = feedMs / Double(max(1, logFrame))
        feedMs = 0
        statLock.unlock()
        logFrame = 0
        logSince = now
        let stab = mainConnection?.activeVideoStabilizationMode.rawValue ?? -1
        print(String(format: "[cam] fps=%.1f feed=%.2fms ", fps, ms) + "zoom=\(d.videoZoomFactor) lens=\(d.lensPosition) focus=\(d.focusMode.rawValue) adj=\(d.isAdjustingFocus) far=\(d.autoFocusRangeRestriction.rawValue) stab=\(stab) iso=\(d.iso) ss=\(d.exposureDuration.seconds) manual=\(manualLens.map { "\($0)" } ?? "nil")")
    }

    /*
     * 화각 재기(앱을 켠 뒤 카메라를 처음 켤 때 한 번) — 폰이 1초 멈춰 있으면 손떨림 보정을 켠 장면(on) → 보정을 끄고 멈춘 장면(off) →
     * 다시 켜고 멈춘 장면(on2)을 밝기 원본(PGM)으로 Documents/lab/fov-<시각>/ 에 남기고 렌즈 값(intrinsics)을 info.json 에 적는다.
     * 맥에서 scripts/velocity-lab/fov-crop.mjs 가 on · off 를 견줘 보정이 화면을 몇 배 키웠나(STAB_CROP_MEASURED 에 넣을 값)를 재고, on · on2 로 그새 폰이
     * 움직이지 않았나 본다. 멈추지 않으면 찍지 않고, 끈 채로 5초 넘게 흔들리면 보정을 되켜고 처음부터.
     */
    /*
     * 가짜 공 알림 — 맥에서 `devicectl … process launch … com.bullpenlog.app -fakeThrow YES` 로 켰을 때만, 측정을 시작하고 8초 뒤 한 번.
     * 공을 던지지 않고 알림 → 클립 → 옮기기 → 계산의 걸린 시간을 잰다(사이트 콘솔 '[velo] clip …').
     */
    private var fakeArmedAt: Double?
    private var fakeDone = false
    private func fakeThrow(_ t: Double) {
        guard !fakeDone, UserDefaults.standard.bool(forKey: "fakeThrow"), trigger.isArmed else {
            if !trigger.isArmed { fakeArmedAt = nil }
            return
        }
        if fakeArmedAt == nil { fakeArmedAt = t }
        guard let since = fakeArmedAt, t - since > 8 else { return }
        fakeDone = true
        print(String(format: "[cam] fake throw at %.2f (wall %.3f)", t, Date().timeIntervalSince1970))
        onThrow?(t - 0.05, 10, "ball", ProcessInfo.processInfo.thermalState.rawValue)
    }

    private static var probeDone = false
    private var probeStage = 0
    private var probeWait = 0
    private var probeStill = 0
    private var probeGrid: [UInt8] = []
    private var probeDir: URL?
    private var probeInfo: [String: Any] = [:]

    private func fovProbe(_ buffer: CMSampleBuffer) {
        guard !DualCameraController.probeDone, let conn = mainConnection, conn.isVideoStabilizationSupported,
              let pixels = CMSampleBufferGetImageBuffer(buffer)
        else { return }
        probeStill = DualCameraController.isStill(pixels, grid: &probeGrid) ? probeStill + 1 : 0
        probeWait += 1
        let want: AVCaptureVideoStabilizationMode = probeStage == 1 ? .off : .standard
        if probeStage == 1, probeWait > 300 {
            setProbeStab(.standard)
            probeStage = 0
            probeWait = 0
            return
        }
        /* 보정을 바꾼 뒤 0.75초는 기다리고, 바뀐 모드로 1초 멈춰 있으면 */
        guard probeWait > 45, probeStill >= 60, (conn.activeVideoStabilizationMode == .off) == (want == .off) else { return }
        if probeStage == 0 {
            let stamp = DateFormatter()
            stamp.dateFormat = "yyyyMMdd-HHmmss"
            guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
            let dir = docs.appendingPathComponent("lab/fov-\(stamp.string(from: Date()))", isDirectory: true)
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            probeDir = dir
            probeInfo = [
                "model": DualCameraController.model,
                "format": String(describing: mainDevice?.activeFormat),
                "zoom": Double(mainDevice?.videoZoomFactor ?? 1),
                "formatFovDeg": formatFov,
                "mainFovDeg": mainFov,
                "intrinsicsSupported": conn.isCameraIntrinsicMatrixDeliverySupported,
                "intrinsicsEnabled": conn.isCameraIntrinsicMatrixDeliveryEnabled,
            ]
        }
        guard let dir = probeDir else { return }
        let name = ["on", "off", "on2"][probeStage]
        var shot: [String: Any] = [
            "stab": conn.activeVideoStabilizationMode.rawValue,
            "width": CVPixelBufferGetWidth(pixels), "height": CVPixelBufferGetHeight(pixels),
        ]
        DualCameraController.writePGM(pixels, to: dir.appendingPathComponent("\(name).pgm"))
        if let data = CMGetAttachment(buffer, key: kCMSampleBufferAttachmentKey_CameraIntrinsicMatrix, attachmentModeOut: nil) as? Data,
           data.count >= MemoryLayout<matrix_float3x3>.size {
            let m = data.withUnsafeBytes { $0.loadUnaligned(as: matrix_float3x3.self) }
            shot["fx"] = Double(m.columns.0.x)
            shot["fy"] = Double(m.columns.1.y)
            shot["cx"] = Double(m.columns.2.x)
            shot["cy"] = Double(m.columns.2.y)
        }
        probeInfo[name] = shot
        print("[cam] fov probe \(name) \(shot)")
        probeStage += 1
        probeWait = 0
        probeStill = 0
        if probeStage == 1 { setProbeStab(.off) }
        if probeStage == 2 { setProbeStab(.standard) }
        if probeStage == 3 {
            DualCameraController.probeDone = true
            if let data = try? JSONSerialization.data(withJSONObject: probeInfo, options: [.prettyPrinted, .sortedKeys]) {
                try? data.write(to: dir.appendingPathComponent("info.json"))
            }
        }
    }

    private func setProbeStab(_ mode: AVCaptureVideoStabilizationMode) {
        sessionQueue.async {
            if let c = self.mainConnection, c.isVideoStabilizationSupported { c.preferredVideoStabilizationMode = mode }
            if let p = self.previewConnection, p.isVideoStabilizationSupported { p.preferredVideoStabilizationMode = mode }
        }
    }

    /// 밝기 48×27 점이 앞 장면과 거의 같나(평균 차 4 밑 — 어두운 방의 잡음은 넘김) — 폰이 멈춰 있나
    static func isStill(_ pixels: CVPixelBuffer, grid: inout [UInt8]) -> Bool {
        CVPixelBufferLockBaseAddress(pixels, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0) else { return false }
        let w = CVPixelBufferGetWidthOfPlane(pixels, 0)
        let h = CVPixelBufferGetHeightOfPlane(pixels, 0)
        let stride = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0)
        let p = base.assumingMemoryBound(to: UInt8.self)
        var next = [UInt8](repeating: 0, count: 48 * 27)
        for j in 0 ..< 27 { for i in 0 ..< 48 { next[j * 48 + i] = p[(h * (2 * j + 1) / 54) * stride + w * (2 * i + 1) / 96] } }
        defer { grid = next }
        guard grid.count == next.count else { return false }
        var sum = 0
        for k in 0 ..< next.count { sum += abs(Int(next[k]) - Int(grid[k])) }
        return Double(sum) / Double(next.count) < 4
    }

    /// 밝기 면(Y)을 그대로 PGM(P5)으로 — 센서 방향(가로)
    static func writePGM(_ pixels: CVPixelBuffer, to url: URL) {
        CVPixelBufferLockBaseAddress(pixels, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0) else { return }
        let w = CVPixelBufferGetWidthOfPlane(pixels, 0)
        let h = CVPixelBufferGetHeightOfPlane(pixels, 0)
        let stride = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0)
        var out = Data("P5\n\(w) \(h)\n255\n".utf8)
        for y in 0 ..< h { out.append(base.advanced(by: y * stride).assumingMemoryBound(to: UInt8.self), count: w) }
        try? out.write(to: url)
    }
    #endif

    /// 받은 장면을 세어 1초마다 알린다(카메라 장면 줄에서)
    private func countFrame(_ t: Double) {
        if fpsSince < 0 { fpsSince = t }
        fpsCount += 1
        guard t - fpsSince >= 1 else { return }
        statLock.lock()
        let feed = feedAcc
        let skipped = feedSkipped
        let captured = screenCaptured
        let netMs = netAcc
        feedAcc = 0
        feedSkipped = 0
        netAcc = 0
        statLock.unlock()
        DispatchQueue.main.async { [weak self] in self?.readScreenCaptured() }
        let writer = mainRecorder.takeStats()
        adaptShutter()
        onFps?([
            "fps": Double(fpsCount - 1) / (t - fpsSince), "dropped": fpsDropped,
            "droppedLate": fpsDroppedLate, "droppedBuffers": fpsDroppedBuffers,
            "shutter": mainDevice?.exposureDuration.seconds ?? 0, "iso": Double(mainDevice?.iso ?? 0),
            "shutterCap": Double(Self.SHUTTER_CAPS[shutterStep]),
            "thermal": ProcessInfo.processInfo.thermalState.rawValue, "feedMs": feed / Double(max(1, fpsCount - 1 - skipped)),
            "feedSkipped": skipped, "writerSkipped": writer.skipped + missingCenterFrames, "cropSkipped": missingCenterFrames, "writerResets": writer.resets,
            "screenCaptured": captured, "netMs": netMs / Double(max(1, fpsCount - 1 - skipped)),
        ])
        if netLog {
            print(String(format: "[net] fps %.1f drop %d thermal %d feed %.2fms skip %d net %.2fms",
                         Double(fpsCount - 1) / (t - fpsSince), fpsDropped, ProcessInfo.processInfo.thermalState.rawValue,
                         feed / Double(max(1, fpsCount - 1 - skipped)), skipped, netMs / Double(max(1, fpsCount - 1 - skipped))))
        }
        missingCenterFrames = 0
        fpsSince = t
        fpsCount = 1
        fpsDropped = 0
        fpsDroppedLate = 0
        fpsDroppedBuffers = 0
    }

    /// 메인에서 — 앱 화면이 기록(화면 기록 · 미러링)되고 있나
    private func readScreenCaptured() {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let on: Bool
        if #available(iOS 17.0, *) {
            on = scene?.traitCollection.sceneCaptureState == .active
        } else {
            on = scene?.screen.isCaptured ?? false
        }
        statLock.lock()
        screenCaptured = on
        statLock.unlock()
    }

    /// 버린 장면(alwaysDiscardsLateVideoFrames) — 처리가 밀렸거나 버퍼가 모자랐다. 까닭을 같이 센다
    func captureOutput(_ output: AVCaptureOutput, didDrop sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard output === mainOutput else { return }
        fpsDropped += 1
        let reason = CMGetAttachment(sampleBuffer, key: kCMSampleBufferAttachmentKey_DroppedFrameReason, attachmentModeOut: nil) as? String
        if reason == (kCMSampleBufferDroppedFrameReason_FrameWasLate as String) { fpsDroppedLate += 1 }
        else if reason == (kCMSampleBufferDroppedFrameReason_OutOfBuffers as String) { fpsDroppedBuffers += 1 }
    }

    // MARK: 렌즈 보정용 장면

    func requestSnapshot(short: Int, done: @escaping ([String: Any]?) -> Void) {
        snapshotLock.lock()
        snapshotWaiters.append((short, done))
        snapshotLock.unlock()
    }

    /*
     * 줄인 밝기 만들기(720×1280 을 한 점씩 · base64)는 장면 줄이 아니라 제 줄에서 — ABS 플레이트 찾기가 0.6초마다 부르는데 장면 콜백 안에서 돌면
     * 그만큼 늦은 장면이 버려졌다(2026-10-20 검토). 장면은 잡아 두기만 한다.
     */
    private let snapshotQueue = DispatchQueue(label: "bullpen.dualcam.snapshot", qos: .utility)

    private func serveSnapshots(_ buffer: CMSampleBuffer) {
        snapshotLock.lock()
        let waiters = snapshotWaiters
        snapshotWaiters.removeAll()
        snapshotLock.unlock()
        guard !waiters.isEmpty else { return }
        snapshotQueue.async {
            for waiter in waiters { waiter.done(DualCameraController.portraitLuma(buffer, short: waiter.short)) }
        }
    }

    /// 장면의 밝기만 세로 화면으로, 짧은 변 short 픽셀로 줄여(2×2 평균) — 영상 범위(16~235)를 0~255 로 편다(웹 캔버스의 밝기와 같게)
    static func portraitLuma(_ buffer: CMSampleBuffer, short: Int) -> [String: Any]? {
        guard let pixels = CMSampleBufferGetImageBuffer(buffer) else { return nil }
        CVPixelBufferLockBaseAddress(pixels, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
        guard CVPixelBufferGetPlaneCount(pixels) >= 1,
              let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0)
        else { return nil }
        let width = CVPixelBufferGetWidthOfPlane(pixels, 0)
        let height = CVPixelBufferGetHeightOfPlane(pixels, 0)
        let stride = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0)
        let src = base.assumingMemoryBound(to: UInt8.self)
        /* 세로 화면: 너비 = 센서 높이, 높이 = 센서 너비. (u, v) = 장면의 (x = v, y = 1 − u) — MotionTrigger 와 같다 */
        let outW = min(short, height)
        let outH = Int((Double(width) * Double(outW) / Double(height)).rounded())
        guard outW >= 2, outH >= 2 else { return nil }
        var range = [UInt8](repeating: 0, count: 256)
        for v in 0..<256 { range[v] = UInt8(max(0, min(255, (v - 16) * 255 / 219))) }
        var out = [UInt8](repeating: 0, count: outW * outH)
        for j in 0..<outH {
            let x = min(width - 2, max(0, Int((Double(j) + 0.5) * Double(width) / Double(outH) - 0.5)))
            for i in 0..<outW {
                let y = min(height - 2, max(0, Int((1 - (Double(i) + 0.5) / Double(outW)) * Double(height) - 0.5)))
                let a = y * stride + x
                let sum = Int(src[a]) + Int(src[a + 1]) + Int(src[a + stride]) + Int(src[a + stride + 1])
                out[j * outW + i] = range[sum >> 2]
            }
        }
        return [
            "luma": Data(out).base64EncodedString(),
            "width": outW, "height": outH,
            "sourceWidth": height, "sourceHeight": width,
        ]
    }

    // MARK: 클립

    /*
     * 알린 공이 그물에 닿은 때 — 공 알림 시각 → 공을 마지막으로 본 시각. 클립을 거기서 일찍 끊는다(makeClips). 그물이 흔들려(덩어리가
     * 넘침) 끝났고 알림 뒤 0.35초 넘게 날았을 때만 믿는다 — 밖 6개는 엔진이 정한 끝과 0.04초 안, 작아져 놓친 공(이어지지 않음)과
     * 실내에서 몸 · 포수 움직임으로 일찍 끊긴 것(0.13 · 0.28초)은 거른다. 150km/h 공도 20m 를 0.35초 넘게 난다.
     */
    private var ballEnds: [(at: Double, end: Double)] = []
    private let ballEndLock = NSLock()
    private func noteBallEnd(_ hit: MotionTrigger.Hit) {
        guard hit.strength == MotionTrigger.END_NET, hit.atSec - hit.ballAt >= 0.35 else { return }
        ballEndLock.lock()
        ballEnds.append((hit.ballAt, hit.atSec))
        if ballEnds.count > 8 { ballEnds.removeFirst() }
        ballEndLock.unlock()
    }
    private func ballEnd(for at: Double) -> Double? {
        ballEndLock.lock()
        defer { ballEndLock.unlock() }
        return ballEnds.last { abs($0.at - at) < 0.02 }?.end
    }
    /// 그물에 닿은 뒤 더 담는 시간(초) — 엔진은 끝 뒤 6장쯤(맞고 튐)을 본다. 0.3 이면 배경 장면이 줄어 값이 1~2% 흔들려 넉넉히
    static let BALL_END_PAD = 0.45

    func makeClips(
        at: Double,
        before: Double,
        after: Double,
        completion: @escaping (Result<(main: DualClip, wide: DualClip?), DualCameraError>) -> Void
    ) {
        clipQueue.async {
            /*
             * 던진 뒤 after 초까지 담긴 조각이 닫힐 때까지 기다린다(조각 0.5초). 공이 그물에 닿은 때를 알면 그 뒤 0.45초에서 일찍
             * 끊는다 — 빠른 공은 알림 뒤 0.6초면 닿는데 늘 1.6초를 기다렸다(결과를 빨리 — 2026-10-08)
             */
            let deadline = Date().addingTimeInterval(5)
            var until = at + after
            while Date() < deadline {
                if let end = self.ballEnd(for: at) { until = min(at + after, end + DualCameraController.BALL_END_PAD) }
                if (self.mainRecorder.latestEnd ?? 0) >= until { break }
                Thread.sleep(forTimeInterval: 0.05)
            }
            while self.wide != nil, Date() < deadline, (self.wideRecorder.latestEnd ?? 0) < until {
                Thread.sleep(forTimeInterval: 0.1)
            }
            let fov = self.clipFov()
            /* 이 구간의 모델 후보(알림 전후 모두 — 후보 버퍼는 PTS 열쇠, 클립 시각으로는 write 가 옮긴다). 모델이 없으면 빈 배열 */
            let hits = self.net?.hits(from: at - before, to: until) ?? []
            guard let main = self.main,
                  let mainClip = self.write(
                    self.mainRecorder, from: at - before, to: until, event: at, label: "main", picked: main,
                    fov: fov.deg, fovSource: fov.source, stabilized: fov.stabilized, hits: hits
                  )
            else {
                completion(.failure(DualCameraError(code: "clip", message: "그 순간의 영상이 없어요(너무 오래됐거나 아직 안 찍혔어요).")))
                return
            }
            let wideClip = self.wide.flatMap {
                self.write(
                    self.wideRecorder, from: at - before, to: until, event: at, label: "wide", picked: $0,
                    fov: self.wideFov, fovSource: "format", stabilized: false, hits: []
                )
            }
            #if DEBUG
            print(String(format: "[cam] clip %.2f~%.2f ready (wall %.3f)", at - before, until, Date().timeIntervalSince1970))
            #endif
            completion(.success((mainClip, wideClip)))
        }
    }

    private func write(
        _ recorder: SegmentRecorder, from: Double, to: Double, event: Double, label: String, picked: Picked,
        fov: Double, fovSource: String, stabilized: Bool, hits: [BallNetTrigger.Hit]
    ) -> DualClip? {
        guard let cut = recorder.clip(from: from, to: to) else { return nil }
        /* 실제로 잘린 구간 안의 후보만, 클립 시각으로 — 모델 입력 px → 세운 화면 비율(0~1) */
        let w = Double(BallNetTrigger.inputW), h = Double(BallNetTrigger.inputH)
        let center = usesWide28 && label == "main"
        let clipHits = center ? hits.map {
            BallNetTrigger.Hit(t:$0.t, x:($0.x-104)*2, y:($0.y-184)*2, d:$0.d*2, score:$0.score)
        } : hits
        let clipped = clipHits.filter { $0.t >= cut.start && $0.t <= cut.end }
        let rows: [[Double]] = clipped.map {
            [(($0.t - cut.start) * 1e4).rounded() / 1e4, (Double($0.x) / w * 1e4).rounded() / 1e4, (Double($0.y) / h * 1e4).rounded() / 1e4,
             (Double($0.d) / w * 1e4).rounded() / 1e4, (Double($0.score) * 1e3).rounded() / 1e3]
        }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("bullpen-dualcam", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(UUID().uuidString)-\(label).mp4")
        do {
            try cut.data.write(to: url)
        } catch {
            return nil
        }
        return DualClip(
            path: url.path,
            eventSec: max(0, event - cut.start),
            durationSec: cut.end - cut.start,
            bytes: cut.data.count,
            fps: picked.fps,
            width: center ? 1080 : picked.height,
            height: center ? 1920 : picked.width,
            fovDeg: center ? Self.narrow(fov, by: 2) : fov,
            fovSource: fovSource,
            stabilized: stabilized,
            frames: cut.frames,
            hits: rows,
            diameterPx51: clipped.map { Double($0.d) },
            luma30: center && (to-from <= 2.1) ? (net?.patches.packet(start:cut.start,end:cut.end,event:event) ?? []) : []
        )
    }
}

// MARK: - 이어 녹화(fMP4 조각) — 최근 몇 초를 쥐고 있다가 청하면 잘라 준다

// Native 1:1 crop for the recorder only. The preview and detector still receive the full 4K frame.
// Use a bounded pool so the encoder cannot retain full-size capture buffers.
final class CenterRecorderInput {
    private var pool: CVPixelBufferPool?
    private let limit = [kCVPixelBufferPoolAllocationThresholdKey: 12] as CFDictionary
    init() {
        let options: [CFString: Any] = [
            kCVPixelBufferWidthKey: 1920, kCVPixelBufferHeightKey: 1080,
            kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
            kCVPixelBufferIOSurfacePropertiesKey: [:] as [String:Any]
        ]
        CVPixelBufferPoolCreate(nil,nil,options as CFDictionary,&pool)
    }
    func copy(_ sample: CMSampleBuffer) -> CMSampleBuffer? {
        guard let pool, let source = CMSampleBufferGetImageBuffer(sample),
              CVPixelBufferGetWidth(source)==3840, CVPixelBufferGetHeight(source)==2160,
              CVPixelBufferGetPixelFormatType(source)==kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange else {return nil}
        var image: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBufferWithAuxAttributes(nil,pool,limit,&image)==kCVReturnSuccess,
              let target=image, transfer(source,target) else {return nil}
        for key in [kCVImageBufferColorPrimariesKey,kCVImageBufferYCbCrMatrixKey,kCVImageBufferTransferFunctionKey] {
            if let v=CVBufferCopyAttachment(source,key,nil) { CVBufferSetAttachment(target,key,v,.shouldPropagate) }
        }
        var desc: CMVideoFormatDescription?
        guard CMVideoFormatDescriptionCreateForImageBuffer(allocator:nil,imageBuffer:target,formatDescriptionOut:&desc)==noErr,
              let format=desc else {return nil}
        var timing=CMSampleTimingInfo()
        guard CMSampleBufferGetSampleTimingInfo(sample,at:0,timingInfoOut:&timing)==noErr else {return nil}
        var result: CMSampleBuffer?
        guard CMSampleBufferCreateReadyWithImageBuffer(allocator:nil,imageBuffer:target,formatDescription:format,sampleTiming:&timing,sampleBufferOut:&result)==noErr else {return nil}
        return result
    }
    private func transfer(_ source: CVPixelBuffer,_ target: CVPixelBuffer) -> Bool {
        guard CVPixelBufferLockBaseAddress(source,.readOnly)==kCVReturnSuccess else {return false}
        defer { CVPixelBufferUnlockBaseAddress(source,.readOnly) }
        guard CVPixelBufferLockBaseAddress(target,[])==kCVReturnSuccess else {return false}
        defer { CVPixelBufferUnlockBaseAddress(target,[]) }
        for plane in 0...1 {
            let srcStep=CVPixelBufferGetBytesPerRowOfPlane(source,plane)
            let dstStep=CVPixelBufferGetBytesPerRowOfPlane(target,plane)
            let top=540 >> plane, rows=1080 >> plane
            guard srcStep>=3840, dstStep>=1920,
                  CVPixelBufferGetHeightOfPlane(source,plane)>=top+rows,
                  CVPixelBufferGetHeightOfPlane(target,plane)>=rows,
                  let src=CVPixelBufferGetBaseAddressOfPlane(source,plane),
                  let dst=CVPixelBufferGetBaseAddressOfPlane(target,plane) else {return false}
            for y in 0..<rows {
                memcpy(dst.advanced(by:y*dstStep),src.advanced(by:(y+top)*srcStep+960),1920)
            }
        }
        return true
    }
}

final class SegmentRecorder: NSObject, AVAssetWriterDelegate {
    private struct Segment {
        let start: Double
        let end: Double
        let data: Data
    }

    private let bitrate: Int
    /// 쥐고 있는 길이(초) — 클립은 길어야 앞뒤 4초라 넉넉히
    private let keepSec: Double = 8
    private let lock = NSLock()
    private var settings: (width: Int, height: Int, fps: Int32, transform: CGAffineTransform)?
    private var writer: AVAssetWriter?
    private var input: AVAssetWriterInput?
    private var initData: Data?
    private var segments: [Segment] = []
    /// 인코더에 넣은 장면의 시각(초) — 쥐고 있는 조각 범위만. 클립이 실제로 담은 장면 수를 세는 데(frames)
    private var pts: [Double] = []
    /*
     * 쓰개가 깨지면(앱이 뒤로 간 사이 인코더가 끊김 · 쓰기 실패) 버리고 이 장면 시각(초)부터 새로 연다. 예전엔 failed 를 한 번 세우면 카메라를
     * 다시 켤 때까지 클립이 하나도 안 나왔다 — 미리보기 · fps 는 멀쩡해 보여 '그 순간의 영상이 없어요'만 이어졌다(2026-10-20 검토).
     */
    private var retryAt = 0.0
    /// 지금 쓰개 — 깨진 옛 쓰개가 늦게 넘긴 조각을 거른다
    private var writerID: ObjectIdentifier?
    /// 1초 진단(takeStats) — 인코더가 안 받아 빠진 장면 · 쓰개를 새로 연 횟수
    private var skipped = 0
    private var resets = 0

    init(bitrate: Int) {
        self.bitrate = bitrate
    }

    func configure(width: Int, height: Int, fps: Int32, transform: CGAffineTransform) {
        lock.lock()
        settings = (width, height, fps, transform)
        writer = nil
        input = nil
        initData = nil
        segments = []
        pts = []
        retryAt = 0
        writerID = nil
        lock.unlock()
    }

    /// 지난 진단 이후 — 인코더가 안 받아 빠진 장면 수 · 쓰개를 새로 연 횟수(읽으면 0 으로)
    func takeStats() -> (skipped: Int, resets: Int) {
        lock.lock()
        defer { skipped = 0; resets = 0; lock.unlock() }
        return (skipped, resets)
    }

    /// 깨진 쓰개를 버린다 — 쥔 조각도 버린다(새 쓰개는 새 머리 조각부터). after 초 뒤 장면부터 다시 연다
    private func reset(at t: Double, after: Double) {
        writer?.cancelWriting()
        writer = nil
        input = nil
        lock.lock()
        initData = nil
        segments = []
        pts = []
        writerID = nil
        retryAt = t + after
        resets += 1
        lock.unlock()
    }

    /// 닫힌 조각 중 가장 늦은 끝 시각(초, 카메라 시계)
    var latestEnd: Double? {
        lock.lock()
        defer { lock.unlock() }
        return segments.last?.end
    }

    func append(_ sampleBuffer: CMSampleBuffer) {
        let t = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
        lock.lock()
        let settings = self.settings
        let retryAt = self.retryAt
        lock.unlock()
        guard let settings, t >= retryAt else { return }
        if let w = writer, w.status == .failed || w.status == .cancelled || w.status == .completed { return reset(at: t, after: 0.5) }
        if writer == nil { start(at: CMSampleBufferGetPresentationTimeStamp(sampleBuffer), settings) }
        guard let writer, let input, writer.status == .writing else { return }
        guard input.isReadyForMoreMediaData else {
            lock.lock()
            skipped += 1
            lock.unlock()
            return
        }
        if input.append(sampleBuffer) {
            lock.lock()
            pts.append(t)
            lock.unlock()
        } else {
            reset(at: t, after: 0.5)
        }
    }

    private func start(at pts: CMTime, _ s: (width: Int, height: Int, fps: Int32, transform: CGAffineTransform)) {
        let writer = AVAssetWriter(contentType: UTType.mpeg4Movie)
        writer.outputFileTypeProfile = .mpeg4AppleHLS
        /*
         * 조각 0.25초 — 클립은 담을 끝이 든 조각이 닫혀야 자른다(1초면 평균 0.5초, 0.5초면 0.25초를 더 기다렸다). 조각은 키 장면에서만
         * 끊기니 키 장면도 0.25초마다(아래) — 키 장면이 늘어난 만큼 비트레이트를 12 → 14Mbps 로 올려 나머지 장면 화질을 지킨다(mainRecorder)
         */
        writer.preferredOutputSegmentInterval = CMTime(seconds: 0.25, preferredTimescale: 600)
        writer.initialSegmentStartTime = pts
        writer.delegate = self
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: s.width,
            AVVideoHeightKey: s.height,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: bitrate,
                AVVideoMaxKeyFrameIntervalDurationKey: 0.25,
                AVVideoExpectedSourceFrameRateKey: Int(s.fps),
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                /* B 장면 없이 — 보이는 차례 = 담긴 차례라 장면 시각을 그대로 쓴다 */
                AVVideoAllowFrameReorderingKey: false,
            ] as [String: Any],
        ])
        input.expectsMediaDataInRealTime = true
        input.transform = s.transform
        guard writer.canAdd(input) else {
            lock.lock()
            retryAt = pts.seconds + 1
            lock.unlock()
            return
        }
        writer.add(input)
        guard writer.startWriting() else {
            lock.lock()
            retryAt = pts.seconds + 1
            lock.unlock()
            return
        }
        writer.startSession(atSourceTime: pts)
        lock.lock()
        writerID = ObjectIdentifier(writer)
        lock.unlock()
        self.writer = writer
        self.input = input
    }

    func finish() {
        guard let writer, let input, writer.status == .writing else { return }
        input.markAsFinished()
        writer.finishWriting {}
        self.writer = nil
        self.input = nil
    }

    func assetWriter(
        _ writer: AVAssetWriter,
        didOutputSegmentData segmentData: Data,
        segmentType: AVAssetSegmentType,
        segmentReport: AVAssetSegmentReport?
    ) {
        lock.lock()
        defer { lock.unlock() }
        /* 버린 옛 쓰개가 늦게 넘긴 조각 — 새 머리 조각과 섞이면 클립이 깨진다 */
        guard writerID == ObjectIdentifier(writer) else { return }
        switch segmentType {
        case .initialization:
            initData = segmentData
        case .separable:
            guard let report = segmentReport?.trackReports.first else { return }
            let start = report.earliestPresentationTimeStamp.seconds
            let end = start + report.duration.seconds
            segments.append(Segment(start: start, end: end, data: segmentData))
            let keepFrom = end - keepSec
            segments.removeAll { $0.end < keepFrom }
            pts.removeAll { $0 < keepFrom }
        @unknown default:
            break
        }
    }

    /// [from, to] 에 걸친 조각들을 한 파일로 — 시작 시각을 0 으로 옮긴다. frames = 그 범위에 실제로 넣은 장면 수
    func clip(from: Double, to: Double) -> (data: Data, start: Double, end: Double, frames: Int)? {
        lock.lock()
        let initData = self.initData
        let picked = segments.filter { $0.end > from && $0.start < to }
        let frames = picked.isEmpty ? 0 : pts.filter { $0 >= picked[0].start && $0 < picked[picked.count - 1].end }.count
        lock.unlock()
        guard let initData, let first = picked.first, let last = picked.last else { return nil }
        var out = initData
        for part in FMP4.rebase(picked.map(\.data)) { out.append(part) }
        return (out, first.start, last.end, frames)
    }
}

// MARK: - 현장 기록(개발용 빌드만)

#if DEBUG
/// 맥에 연결해 깐 개발용 앱에서만 — 측정 중(armed)인 장면을 높은 화질(H.264 30Mbps, 키 장면 0.5초)로 앱 문서 폴더
/// Documents/lab/<세션 시각>/ 에 1분 조각 영상으로 남기고, 던짐 알림(공 · 움직임)을 events.jsonl 에 적는다. 맥에서
/// scripts/velocity-lab/pull-device.sh 로 가져와 공 찾기(ball-trigger 시험대) · 구속 엔진을 실제 현장 장면으로 맞춘다.
/// 조각 이름의 숫자는 첫 장면의 카메라 시계(초) — 알림의 시각과 같은 시계다. 모두 합쳐 60조각(약 1시간 · 13GB — 스피드건과 같이 던지는
/// 불펜 한 번이 다 남게)이 넘거나 폰의 남은 공간이 5GB 밑이면 오래된 것부터 지운다.
final class LabRecorder {
    private var root: URL?
    private var dir: URL?
    private var settings: (width: Int, height: Int, fps: Int32, transform: CGAffineTransform)?
    private var writer: AVAssetWriter?
    private var input: AVAssetWriterInput?
    private var fileStart = 0.0
    private let segmentSec = 60.0
    private let keepFiles = 60
    private let minFreeBytes: Int64 = 5_000_000_000

    func configure(width: Int, height: Int, fps: Int32, transform: CGAffineTransform, info: [String: Any]) {
        finish()
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        let stamp = DateFormatter()
        stamp.dateFormat = "yyyyMMdd-HHmmss"
        let root = docs.appendingPathComponent("lab", isDirectory: true)
        let dir = root.appendingPathComponent(stamp.string(from: Date()), isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var meta = info
        meta["width"] = width
        meta["height"] = height
        meta["fps"] = Int(fps)
        if let data = try? JSONSerialization.data(withJSONObject: meta, options: [.prettyPrinted]) {
            try? data.write(to: dir.appendingPathComponent("session.json"))
        }
        self.root = root
        self.dir = dir
        settings = (width, height, fps, transform)
    }

    /// 카메라 장면 줄에서
    func append(_ buffer: CMSampleBuffer, armed: Bool) {
        guard armed else {
            finish()
            return
        }
        let t = CMSampleBufferGetPresentationTimeStamp(buffer).seconds
        if writer == nil || t - fileStart >= segmentSec {
            finish()
            start(at: CMSampleBufferGetPresentationTimeStamp(buffer))
        }
        guard let writer, let input, writer.status == .writing, input.isReadyForMoreMediaData else { return }
        input.append(buffer)
    }

    func event(_ hit: MotionTrigger.Hit) {
        guard let dir else { return }
        let line = String(
            format: "{\"t\":%.4f,\"kind\":\"%@\",\"strength\":%.2f,\"length\":%d,\"areaFirst\":%.1f,\"areaLast\":%.1f,\"x\":%.1f,\"y\":%.1f}\n",
            hit.atSec, hit.kind, hit.strength, hit.length, hit.areaFirst, hit.areaLast, hit.x, hit.y
        )
        let url = dir.appendingPathComponent("events.jsonl")
        if let h = try? FileHandle(forWritingTo: url) {
            h.seekToEndOfFile()
            h.write(Data(line.utf8))
            try? h.close()
        } else {
            try? Data(line.utf8).write(to: url)
        }
    }

    func finish() {
        guard let writer, let input else { return }
        self.writer = nil
        self.input = nil
        if writer.status == .writing {
            input.markAsFinished()
            writer.finishWriting { [weak self] in self?.prune() }
        }
    }

    private func start(at pts: CMTime) {
        guard let dir, let s = settings else { return }
        let url = dir.appendingPathComponent(String(format: "%.3f.mp4", pts.seconds))
        guard let writer = try? AVAssetWriter(outputURL: url, fileType: .mp4) else { return }
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: s.width,
            AVVideoHeightKey: s.height,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: 30_000_000,
                AVVideoMaxKeyFrameIntervalDurationKey: 0.5,
                AVVideoExpectedSourceFrameRateKey: Int(s.fps),
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                AVVideoAllowFrameReorderingKey: false,
            ] as [String: Any],
        ])
        input.expectsMediaDataInRealTime = true
        input.transform = s.transform
        guard writer.canAdd(input) else { return }
        writer.add(input)
        guard writer.startWriting() else { return }
        writer.startSession(atSourceTime: pts)
        self.writer = writer
        self.input = input
        fileStart = pts.seconds
    }

    /// 모든 세션의 조각을 합쳐 keepFiles 개 · 남은 공간 minFreeBytes 를 지킨다(오래된 것부터 지움, 가장 새 조각은 남김)
    private func prune() {
        guard let root else { return }
        let fm = FileManager.default
        let dirs = (try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
        var files: [(URL, Date)] = []
        for d in dirs {
            let items = (try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: [.creationDateKey])) ?? []
            for f in items where f.pathExtension == "mp4" {
                let date = (try? f.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast
                files.append((f, date))
            }
        }
        var left = files.count
        for (f, _) in files.sorted(by: { $0.1 < $1.1 }).dropLast() {
            let free = (try? root.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?
                .volumeAvailableCapacityForImportantUsage ?? Int64.max
            guard left > keepFiles || free < minFreeBytes else { break }
            try? fm.removeItem(at: f)
            left -= 1
        }
    }
}
#endif

// MARK: - fMP4 시각 옮기기

/// 잘라 낸 조각들은 녹화를 시작한 때부터의 시각(tfdt · sidx)을 들고 있다 — 그대로 이으면 영상이 몇 분 뒤에서 시작하는
/// 파일이 된다. 첫 조각의 시각을 0 으로 빼 준다.
enum FMP4 {
    private struct Box {
        let type: String
        let start: Int
        let header: Int
    }

    static func rebase(_ segments: [Data]) -> [Data] {
        var tfdtBase: UInt64?
        var sidxBase: UInt64?
        return segments.map { segment in
            var bytes = [UInt8](segment)
            for box in boxes(bytes, from: 0, to: bytes.count) {
                switch box.type {
                case "tfdt":
                    shift(&bytes, versionAt: box.start + box.header, valueAt: box.start + box.header + 4, base: &tfdtBase)
                case "sidx":
                    /* 판 · 표시(4) · reference_ID(4) · timescale(4) 다음이 earliest_presentation_time */
                    shift(&bytes, versionAt: box.start + box.header, valueAt: box.start + box.header + 12, base: &sidxBase)
                default:
                    break
                }
            }
            return Data(bytes)
        }
    }

    /// 상자들 — moof · traf 는 안까지 들어간다
    private static func boxes(_ b: [UInt8], from: Int, to: Int) -> [Box] {
        var out: [Box] = []
        var pos = from
        while pos + 8 <= to {
            var size = Int(be32(b, pos))
            let type = String(bytes: b[(pos + 4)..<(pos + 8)], encoding: .ascii) ?? ""
            var header = 8
            if size == 1 {
                guard pos + 16 <= to else { break }
                size = Int(be64(b, pos + 8))
                header = 16
            } else if size == 0 {
                size = to - pos
            }
            guard size >= header, pos + size <= to else { break }
            out.append(Box(type: type, start: pos, header: header))
            if type == "moof" || type == "traf" {
                out.append(contentsOf: boxes(b, from: pos + header, to: pos + size))
            }
            pos += size
        }
        return out
    }

    private static func shift(_ b: inout [UInt8], versionAt: Int, valueAt: Int, base: inout UInt64?) {
        guard versionAt < b.count else { return }
        let wide = b[versionAt] == 1
        guard valueAt + (wide ? 8 : 4) <= b.count else { return }
        let value = wide ? be64(b, valueAt) : UInt64(be32(b, valueAt))
        if base == nil { base = value }
        let next = value >= base! ? value - base! : 0
        if wide {
            for i in 0..<8 { b[valueAt + i] = UInt8((next >> (56 - 8 * UInt64(i))) & 0xff) }
        } else {
            let v = UInt32(truncatingIfNeeded: next)
            for i in 0..<4 { b[valueAt + i] = UInt8((v >> (24 - 8 * UInt32(i))) & 0xff) }
        }
    }

    private static func be32(_ b: [UInt8], _ at: Int) -> UInt32 {
        (UInt32(b[at]) << 24) | (UInt32(b[at + 1]) << 16) | (UInt32(b[at + 2]) << 8) | UInt32(b[at + 3])
    }

    private static func be64(_ b: [UInt8], _ at: Int) -> UInt64 {
        (UInt64(be32(b, at)) << 32) | UInt64(be32(b, at + 4))
    }
}

// MARK: - 던짐 알아채기

// BALL_TRIGGER_BEGIN — 맥 시험대(scripts/velocity-lab 의 ball-trigger 하네스)가 이 구간을 그대로 떼어 쓴다. Capacitor 없이 돌아야 한다.
import CoreMedia

/// 날아가는 공으로 던짐을 알아챈다(2026-10-08 사용자: "공을 던지지도 않았는데 투구를 인식했다고 계산으로 넘어간다 — 실제로 날아가는
/// 투구를 인식했을 때만"). 예전에는 볼 자리의 움직임 크기만 봐서, 측정을 시작할 때 초점을 다시 맞추느라 렌즈가 움직이거나(화면 전체가
/// 바뀜) 사람이 지나가도 던짐으로 알렸다.
///
/// 장면을 짧은 변 270칸 남짓으로 줄여, 앞 장면 · 뒤 장면 모두와 다른 곳(세 장면 차이 — 지나간 자리의 잔상이 안 남는다)만 남긴다.
/// 그중 작고 옹골진 덩어리를 장면마다 이어, 6장 넘게 같은 길로 가면서 투수 뒤면 크기가 0.4배 밑으로 줄 때(멀어지는 공), 포수 뒤면
/// 2배 넘게 클 때(다가오는 공)만 알린다. 투수 손 · 팔은 공처럼 빨리 작아지지 않는다(0.1초에 공은 3m → 6.5m 로 넓이 0.2배, 손은 0.6배쯤).
/// 화면의 12% 넘게 한꺼번에 바뀌면(초점 · 노출 · 폰 흔들림) 그 장면은 버린다. 시각은 공이 처음 보인 장면.
final class MotionTrigger {
    static let defaultRoi = CGRect(x: 0.15, y: 0.15, width: 0.7, height: 0.7)

    struct Hit {
        /// 'ball' = 날아가는 공이 확실함(바로 알린다) · 'motion' = 볼 자리가 크게 움직임(공인지는 사이트가 영상으로 가른다)
        let kind: String
        let atSec: Double
        let strength: Double
        /// 이은 장면 수 · 처음 · 끝 넓이(줄인 칸) · 처음 자리(줄인 칸) — 시험대 · 콘솔용
        let length: Int
        let areaFirst: Double
        let areaLast: Double
        let x: Double
        let y: Double
        /// 'end'(알린 공의 길이 끊김 — 그물 · 미트에 닿거나 놓침)일 때 그 공을 알린 시각(atSec 은 공을 마지막으로 본 시각)
        var ballAt = 0.0
        /// 'motion' 일 때 바뀐 곳이 화면 4×4 칸 중 몇 칸에 퍼졌나(직전 장면들 평균) — 시험대 · 콘솔용
        var spread = 0.0
    }

    private struct Point {
        let f: Int
        let t: Double
        /// 첫 장면 기준 자리(줄인 칸) — 폰이 밀린 만큼(cums)을 더해, 손에 든 폰에서도 공 길이 흔들림 없이 이어진다
        let x: Double
        let y: Double
        let a: Double
        let fill: Double
        /// 그 장면에서 바뀐 칸의 몫 — 흔들림을 뺀 뒤에도 화면이 통째로 바뀌면(돌림 · 앞뒤로 움직임 · 폰을 만짐) 크다
        let moved: Double
        /// 그 장면의 화면 자리(줄인 칸) — 가운데 70% 검사 · 알림용
        let rx: Double
        let ry: Double
    }

    private struct Blob {
        var area = 0
        var sx = 0.0
        var sy = 0.0
        var minX = Int.max, maxX = 0, minY = Int.max, maxY = 0
    }

    private let lock = NSLock()
    private var armed = true
    private var receding = true

    /// 측정 중인가(알림을 내는가)
    var isArmed: Bool {
        lock.lock()
        defer { lock.unlock() }
        return armed
    }
    private var quietUntil = -Double.infinity

    private var step = 0
    private var gw = 0
    private var gh = 0
    private var grids: [[UInt8]] = []
    private var times: [Double] = []
    /// 장면마다 앞 장면에서 밀린 만큼(shiftOf) · 그 누적(첫 장면 기준) — grids 와 같은 차례
    private var shifts: [(Int, Int)] = []
    private var cums: [(Double, Double)] = []
    private var frame = 0
    /*
     * 두 번째 길 — 0.2초 전 장면과 견준다(2026-10-16). 투수 1m 뒤 폰에서 공은 화면에서 거의 제자리에 머문 채 작아지며 날아간다. 세 장면
     * 차이는 앞 장면에도 같은 자리에 공(더 크게)이 있어 테두리만 남아, 놓은 직후의 큰 공이 덩어리로 안 잡혔다(10-16 IMG_7873 7구 중
     * 3구를 공으로 못 알아챔). 0.2초 전에는 그 자리에 공이 없어(아직 손에) 원판 그대로 보인다. 같은 문(6장 · 줄어듦 · 직선 · 가운데)을 지나야 알린다.
     */
    private var hist: [(t: Double, g: [UInt8], cx: Double, cy: Double)] = []
    private var tracksOld: [[Point]] = []
    private var tracks: [[Point]] = []
    private var lastHit = -Double.infinity
    private var lastSeed = -Double.infinity
    /// 알린 공의 길 — 알린 뒤에도 이어 가다 3장 넘게 안 이어지면 'end' 를 한 번 알린다(앱이 클립을 거기서 일찍 끊는다)
    private var follow: [Point]?

    /// 장면의 몇 할이 한꺼번에 바뀌면 그 장면을 버리나
    static let GLOBAL_FRACTION = 0.12
    /// 이을 장면 수 · 투수 뒤 줄어든 배율 · 포수 뒤 커진 배율 · 처음(투수 뒤) · 끝(포수 뒤) 넓이의 바닥(줄인 칸)
    static let MIN_LENGTH = 6
    static let SHRINK = 0.35
    static let GROW = 2.5
    /*
     * 60(2026-10-09, 예전 22) — 폰이 투수 1m 뒤라 진짜 공은 놓자마자 크게 보인다(처음 137~420칸). 처음부터 작게(24~43칸, 8m 넘게) 보인
     * '공'은 펄럭이는 과녁 천 · 헛것(4)이거나 늦게 알아챈 진짜 공(4)이었고, 늦게 알아챈 공은 모두 0.5초 안에 움직임 알림이 먼저 잡아 그쪽
     * 계산이 더 맞았다(75.7 대 107.5km/h — 공 알림 구간은 릴리스 뒤에서 시작한다). 19개 시험 영상은 릴리스 뒤부터 자른 129 하나만 빠진다.
     */
    static let MIN_AREA = 60.0
    /// 이은 자리가 직선에서 벗어난 정도(줄인 칸, 제곱평균) — 잡티 길은 이리저리 튄다
    static let MAX_WOBBLE = 6.0
    /// 한 장면의 덩어리가 이보다 많으면 공 찾기를 쉰다
    static let MAX_BLOBS = 80
    /// 공 길 동안 바뀐 칸 몫의 평균 상한 — 흔들림(밀림)을 뺀 뒤의 값이다
    static let MAX_MOVED = 0.016
    /// 한 장면 사이에 폰이 밀렸다고 볼 수 있는 가장 큰 값(줄인 칸, 1080p 에서 32px)
    static let SHIFT_MAX = 8
    /// 알린 뒤 쉬는 시간(초)
    static let REST_SEC = 1.0
    /// 공을 알린 뒤 이만큼(초)은 움직임을 알리지 않는다 — 포수가 공을 돌려주거나 투수가 걸어가는 움직임마다 사이트가 3초 영상을 받아
    /// 조용히 재는 헛일이 공마다 하나씩 붙었다(배터리 · 발열)
    static let MOTION_AFTER_BALL = 4.0
    /// 움직임이 화면 4×4 칸 중 이만큼 넘게 퍼졌으면 폰이 흔들린 것으로 보고 알리지 않는다
    static let MOTION_MAX_SPREAD = 6.0
    /// 시험대용 — 6장 넘게 이은 길을 볼 때마다(앱에서는 nil)
    var debug: ((String) -> Void)?

    func update(armed: Bool?, roi: CGRect?) {
        lock.lock()
        if let armed {
            /* 측정을 시작하면 초점을 다시 맞춘다(렌즈가 움직여 화면 전체가 바뀐다) — 1초는 보지 않는다 */
            if armed, !self.armed { quietUntil = max(quietUntil, lastFrameTime + 1.0) }
            self.armed = armed
        }
        _ = roi
        lock.unlock()
    }

    /// 공이 멀어지나(투수 뒤) · 다가오나(포수 뒤)
    func setReceding(_ v: Bool) {
        lock.lock()
        receding = v
        lock.unlock()
    }

    /// 이 시각까지 보지 않는다(초점이 움직이는 동안 등)
    func quiet(until t: Double) {
        lock.lock()
        quietUntil = max(quietUntil, t)
        lock.unlock()
    }

    private var lastFrameTime = 0.0

    func feed(_ sampleBuffer: CMSampleBuffer) -> Hit? {
        guard let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return nil }
        let t = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
        CVPixelBufferLockBaseAddress(pixels, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
        guard CVPixelBufferGetPlaneCount(pixels) >= 1,
              let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0)
        else { return nil }
        return feed(
            luma: base.assumingMemoryBound(to: UInt8.self),
            width: CVPixelBufferGetWidthOfPlane(pixels, 0),
            height: CVPixelBufferGetHeightOfPlane(pixels, 0),
            stride: CVPixelBufferGetBytesPerRowOfPlane(pixels, 0),
            t: t
        )
    }

    func feed(luma: UnsafePointer<UInt8>, width: Int, height: Int, stride: Int, t: Double) -> Hit? {
        lock.lock()
        let armed = self.armed
        let receding = self.receding
        let quietUntil = self.quietUntil
        lastFrameTime = t
        lock.unlock()

        let s = max(1, Int((Double(min(width, height)) / 270).rounded()))
        if s != step || gw != width / s || gh != height / s {
            step = s
            gw = width / s
            gh = height / s
            grids = []
            times = []
            shifts = []
            cums = []
            tracks = []
            hist = []
            tracksOld = []
        }
        let n = gw * gh
        var g = [UInt8](repeating: 0, count: n)
        let o1 = s / 4, o2 = (3 * s) / 4
        g.withUnsafeMutableBufferPointer { gp in
            for j in 0..<gh {
                let r1 = (j * s + o1) * stride, r2 = (j * s + o2) * stride
                for i in 0..<gw {
                    let x1 = i * s + o1, x2 = i * s + o2
                    let sum = Int(luma[r1 + x1]) + Int(luma[r1 + x2]) + Int(luma[r2 + x1]) + Int(luma[r2 + x2])
                    gp[j * gw + i] = UInt8(truncatingIfNeeded: sum >> 2)
                }
            }
        }
        /*
         * 흔들림 빼기(2026-10-14 사용자: "흔들림 빼고 보기") — 손에 든 폰은 장면마다 화면이 통째로 밀려, 세 장면 차이에 무늬 있는 곳이
         * 모두 남았다. 그래서 진짜 공도 '화면이 통째로 움직임'(MAX_MOVED)으로 버려져 손으로 재면 아무것도 안 잡혔다(10-12). 앞 장면에서
         * 밀린 만큼을 재(shiftOf) 그만큼 옮겨 견준다. 삼각대 위에서는 밀림이 0 이라 예전과 같다.
         */
        let sh = grids.last.map { MotionTrigger.shiftOf(prev: $0, cur: g, gw: gw, gh: gh) } ?? (0, 0)
        let c0 = cums.last ?? (0, 0)
        grids.append(g)
        times.append(t)
        shifts.append(sh)
        cums.append((c0.0 + Double(sh.0), c0.1 + Double(sh.1)))
        hist.append((t, g, c0.0 + Double(sh.0), c0.1 + Double(sh.1)))
        while let h0 = hist.first, h0.t < t - 0.6 { hist.removeFirst() }
        frame += 1
        if grids.count > 3 {
            grids.removeFirst()
            times.removeFirst()
            shifts.removeFirst()
            cums.removeFirst()
        }
        guard grids.count == 3 else { return nil }
        /* 가운데 장면(b)을 본다 — 앞(a) · 뒤(c) 모두와 다른 곳만. b(x) ≈ a(x + 밀림 b) ≈ c(x − 밀림 c) */
        let tb = times[1]
        let (abx, aby) = shifts[1]
        let (bcx, bcy) = shifts[2]
        let (offX, offY) = cums[1]
        let fb = frame - 1
        guard tb >= quietUntil else {
            tracks.removeAll()
            tracksOld.removeAll()
            motionQuietSince = tb
            return nil
        }

        var d = [UInt8](repeating: 0, count: n)
        var sumD = 0
        var sumE = 0
        var nE = 0
        let ex0 = gw * 15 / 100, ex1 = gw * 85 / 100, ey0 = gh * 15 / 100, ey1 = gh * 85 / 100
        grids[0].withUnsafeBufferPointer { a in
            grids[1].withUnsafeBufferPointer { b in
                grids[2].withUnsafeBufferPointer { c in
                    d.withUnsafeMutableBufferPointer { dp in
                        for j in 0..<gh {
                            let ja = j + aby, jc = j - bcy
                            let rowOk = ja >= 0 && ja < gh && jc >= 0 && jc < gh
                            for i in 0..<gw {
                                let k = j * gw + i
                                let ia = i + abx, ic = i - bcx
                                /* 옮기면 화면 밖인 칸은 견줄 것이 없다 — 바뀌지 않은 것으로 */
                                guard rowOk, ia >= 0, ia < gw, ic >= 0, ic < gw else {
                                    dp[k] = 0
                                    continue
                                }
                                let bb = Int(b[k])
                                let m = min(abs(bb - Int(a[ja * gw + ia])), abs(bb - Int(c[jc * gw + ic])))
                                dp[k] = UInt8(m)
                                sumD += m
                            }
                        }
                    }
                    /* 움직임 세기 — 가운데 70% 에서 장면 b 와 c 의 차이(예전 알아채기와 같은 뜻, 밀림을 뺀 뒤) */
                    for j in Swift.stride(from: ey0, to: ey1, by: 2) {
                        let jc = j - bcy
                        guard jc >= 0, jc < gh else { continue }
                        for i in Swift.stride(from: ex0, to: ex1, by: 2) {
                            let ic = i - bcx
                            guard ic >= 0, ic < gw else { continue }
                            sumE += abs(Int(c[jc * gw + ic]) - Int(b[j * gw + i]))
                            nE += 1
                        }
                    }
                }
            }
        }
        let energy = Double(sumE) / Double(max(1, nE))
        let thr = max(12, Int((Double(sumD) / Double(n) * 4).rounded()))
        /* 가장자리 3% 는 보지 않는다 */
        let mx = max(1, gw * 3 / 100), my = max(1, gh * 3 / 100)
        var over = 0
        var tiles = [Int](repeating: 0, count: 16)
        for j in my..<(gh - my) {
            let ty = min(3, (j - my) * 4 / (gh - 2 * my))
            for i in mx..<(gw - mx) where Int(d[j * gw + i]) > thr {
                over += 1
                tiles[ty * 4 + min(3, (i - mx) * 4 / (gw - 2 * mx))] += 1
            }
        }
        /* 바뀐 곳이 화면에 얼마나 퍼졌나 — 칸의 0.3% 넘게 바뀐 칸 수(0~16). 손에 든 폰은 무늬 있는 곳 모두, 몸 움직임은 몇 칸 */
        let tileCells = max(1, (gw - 2 * mx) * (gh - 2 * my) / 16)
        spreads.append(Double(tiles.filter { Double($0) > max(3, 0.003 * Double(tileCells)) }.count))
        if spreads.count > 8 { spreads.removeFirst() }
        if Double(over) / Double(n) > MotionTrigger.GLOBAL_FRACTION {
            /* 초점 · 노출 · 폰 흔들림 — 공도 움직임도 아니다(따라가던 공은 여기서 끝으로 본다) */
            tracks.removeAll()
            tracksOld.removeAll()
            motionQuietSince = tb
            return endFollow(MotionTrigger.END_GLOBAL)
        }

        trackOld(fb: fb, tb: tb, offX: offX, offY: offY, mx: mx, my: my, moved: Double(over) / Double(n))

        /* 덩어리(4이웃) */
        var seen = [Bool](repeating: false, count: n)
        var blobs: [Blob] = []
        var stack: [Int] = []
        let maxArea = max(40, n / 250)
        outer: for j in my..<(gh - my) {
            for i in mx..<(gw - mx) {
                let k0 = j * gw + i
                guard !seen[k0], Int(d[k0]) > thr else { continue }
                var bl = Blob()
                stack.removeAll(keepingCapacity: true)
                stack.append(k0)
                seen[k0] = true
                while let k = stack.popLast() {
                    let x = k % gw, y = k / gw
                    bl.area += 1
                    bl.sx += Double(x)
                    bl.sy += Double(y)
                    bl.minX = min(bl.minX, x); bl.maxX = max(bl.maxX, x)
                    bl.minY = min(bl.minY, y); bl.maxY = max(bl.maxY, y)
                    if bl.area > maxArea * 4 { continue }
                    for nb in [k - 1, k + 1, k - gw, k + gw] {
                        guard nb >= 0, nb < n, !seen[nb], Int(d[nb]) > thr else { continue }
                        let nx = nb % gw
                        guard abs(nx - x) <= 1, nx >= mx, nx < gw - mx, nb / gw >= my, nb / gw < gh - my else { continue }
                        seen[nb] = true
                        stack.append(nb)
                    }
                }
                blobs.append(bl)
                if blobs.count > MotionTrigger.MAX_BLOBS { break outer }
            }
        }
        /* 잔 덩어리가 너무 많은 장면(흔들리는 그물 · 잎) — 공을 믿고 가를 수 없다. 움직임 세기만 본다 */
        guard blobs.count <= MotionTrigger.MAX_BLOBS else {
            tracks.removeAll()
            /* 따라가던 공이 그물에 맞아 그물이 흔들린다 — 거기가 끝 */
            if let end = endFollow(MotionTrigger.END_NET) { return end }
            guard armed else { return nil }
            if let hit = oldHit(fb: fb, tb: tb, receding: receding) { return hit }
            return motionHit(energy: energy, t: tb)
        }
        var points: [Point] = []
        for bl in blobs where bl.area >= 2 && bl.area <= maxArea {
            let w = bl.maxX - bl.minX + 1, h = bl.maxY - bl.minY + 1
            let fill = Double(bl.area) / Double(w * h)
            guard Double(max(w, h)) / Double(min(w, h)) <= 3, fill >= 0.3 else { continue }
            let rx = bl.sx / Double(bl.area), ry = bl.sy / Double(bl.area)
            points.append(Point(
                f: fb, t: tb, x: rx + offX, y: ry + offY, a: Double(bl.area), fill: fill,
                moved: Double(over) / Double(n), rx: rx, ry: ry
            ))
        }

        /* 잇기 — 직전 두 장면 안에 끝난 길에서, 예상 자리에 가깝고 넓이가 3배 넘게 안 바뀐 것 */
        let maxStep = Double(max(gw, gh)) * 0.06
        var used = [Bool](repeating: false, count: points.count)
        var kept: [[Point]] = []
        for var tr in tracks {
            guard let last = tr.last, fb - last.f <= 2 else { continue }
            var px = last.x, py = last.y
            if tr.count >= 2 {
                let prev = tr[tr.count - 2]
                let df = Double(max(1, last.f - prev.f))
                px += (last.x - prev.x) / df * Double(fb - last.f)
                py += (last.y - prev.y) / df * Double(fb - last.f)
            }
            var best = -1
            var bestD = maxStep * Double(fb - last.f)
            for (k, p) in points.enumerated() where !used[k] {
                let r = p.a / last.a
                guard r > 0.33, r < 3 else { continue }
                let dd = hypot(p.x - px, p.y - py)
                if dd <= bestD { bestD = dd; best = k }
            }
            if best >= 0 {
                used[best] = true
                tr.append(points[best])
            }
            kept.append(tr)
        }
        for (k, p) in points.enumerated() where !used[k] && kept.count < 80 { kept.append([p]) }
        tracks = kept

        if var fl = follow, let last = fl.last {
            /* 알린 공을 이어 간다 — 길 잇기와 같은 자리 · 넓이 조건(다른 길이 가져간 덩어리여도 된다) */
            let prev = fl[fl.count - 2]
            let df = Double(max(1, last.f - prev.f))
            let px = last.x + (last.x - prev.x) / df * Double(fb - last.f)
            let py = last.y + (last.y - prev.y) / df * Double(fb - last.f)
            var best: Point?
            var bestD = maxStep * Double(fb - last.f)
            for p in points where p.a / last.a > 0.33 && p.a / last.a < 3 {
                let dd = hypot(p.x - px, p.y - py)
                if dd <= bestD { bestD = dd; best = p }
            }
            if let best {
                fl.append(best)
                follow = fl
            } else if fb - last.f > 3 {
                return endFollow(MotionTrigger.END_LOST)
            }
        }

        guard armed else { return nil }
        if tb - lastHit >= MotionTrigger.REST_SEC, let (hit, tr) = ballHit(fb: fb, receding: receding, in: tracks) {
            lastHit = tb
            tracks.removeAll()
            tracksOld.removeAll()
            follow = tr
            return hit
        }
        if tb - lastHit >= MotionTrigger.REST_SEC, tb - lastSeed >= MotionTrigger.REST_SEC,
           let (hit, _) = ballHit(fb: fb, receding: receding, in: tracks, strict: false),
           hit.areaFirst >= MotionTrigger.SEED_MIN_AREA {
            return seed(hit, tb: tb)
        }
        if let hit = oldHit(fb: fb, tb: tb, receding: receding) { return hit }
        return motionHit(energy: energy, t: tb)
    }

    /// 두 번째 길(0.2초 전 장면과 견줌)에서 본 공을 알린다 — 첫 길과 같은 문. 이 공은 세 장면 차이로 이어 가지 못해 'end' 를 내지 않는다
    /// (앱이 클립을 기본 길이로 자른다 — 공이 끝까지 담긴다)
    private func oldHit(fb: Int, tb: Double, receding: Bool) -> Hit? {
        guard tb - lastHit >= MotionTrigger.REST_SEC, tb - lastSeed >= MotionTrigger.REST_SEC,
              let (hit, _) = ballHit(fb: fb, receding: receding, in: tracksOld, strict: false),
              hit.areaFirst >= MotionTrigger.SEED_MIN_AREA
        else { return nil }
        return seed(hit, tb: tb)
    }

    /*
     * 공 후보(seed) — 두 번째 길 · 길 뒷부분에서 본 공. 진짜 공을 많이 더 잡지만(10-16 7구 중 3구) 사람 · 장갑도 가끔 지나간다. 화면에 띄우지
     * 않고 사이트가 그 시각으로 재 보게 하고(공 길이 나오면 그때 보인다), 헛것이면 조용히 넘긴다. 'end' 는 내지 않는다(이어 가지 못한다).
     */
    private func seed(_ hit: Hit, tb: Double) -> Hit {
        /* 확실한 공과 달리 움직임 알림은 막지 않는다(헛 후보가 뒤따르는 진짜 던짐의 움직임 알림을 4초 막지 않게) */
        lastSeed = tb
        tracks.removeAll()
        tracksOld.removeAll()
        follow = nil
        return Hit(kind: "seed", atSec: hit.atSec, strength: hit.strength, length: hit.length, areaFirst: hit.areaFirst,
                   areaLast: hit.areaLast, x: hit.x, y: hit.y)
    }

    /// 길 앞에서 떼어 볼 장면 수(손 · 공 덩어리가 먼저 붙은 길) · 알릴 수 있는 가장 긴 길(진짜 공은 6~12장 안에 문을 지난다 — 길게 이어진
    /// 뒤에 늦게 지나는 것은 알린 공의 남은 길이거나 굴러가는 공)
    static let SUFFIX_MAX = 3
    /// 공 후보의 처음 넓이 바닥(줄인 칸) — 공은 놓은 직후 146~368칸(10-16), 걸어가는 사람 · 장갑의 헛것은 72 · 86칸이었다
    static let SEED_MIN_AREA = 100.0
    static let MAX_HIT_LENGTH = 20
    /// 두 번째 길의 0.2초 · 덩어리 수 상한(잎 · 그물이 0.2초 사이에 더 많이 바뀐다)
    static let OLD_SEC = 0.2
    static let MAX_BLOBS_OLD = 120

    /// 가운데 장면(b)을 0.2초 전 장면과 견줘 작고 옹골진 덩어리를 tracksOld 에 잇는다 — 첫 길과 같은 덩어리 · 잇기 문
    private func trackOld(fb: Int, tb: Double, offX: Double, offY: Double, mx: Int, my: Int, moved: Double) {
        guard let old = hist.last(where: { $0.t <= tb - MotionTrigger.OLD_SEC + 1e-6 }), grids.count == 3 else {
            tracksOld.removeAll()
            return
        }
        let n = gw * gh
        /* b(x) ≈ old(x + (b 의 누적 밀림 − old 의 누적 밀림)) */
        let dx = Int((offX - old.cx).rounded()), dy = Int((offY - old.cy).rounded())
        var d = [UInt8](repeating: 0, count: n)
        var sum = 0
        grids[1].withUnsafeBufferPointer { b in
            old.g.withUnsafeBufferPointer { o in
                d.withUnsafeMutableBufferPointer { dp in
                    for j in 0..<gh {
                        let jo = j + dy
                        guard jo >= 0, jo < gh else { continue }
                        for i in 0..<gw {
                            let io = i + dx
                            guard io >= 0, io < gw else { continue }
                            let m = abs(Int(b[j * gw + i]) - Int(o[jo * gw + io]))
                            dp[j * gw + i] = UInt8(m)
                            sum += m
                        }
                    }
                }
            }
        }
        let thr = max(12, Int((Double(sum) / Double(n) * 4).rounded()))
        let maxArea = max(40, n / 250)
        var seen = [Bool](repeating: false, count: n)
        var stack: [Int] = []
        var points: [Point] = []
        var count = 0
        for j in my..<(gh - my) {
            for i in mx..<(gw - mx) {
                let k0 = j * gw + i
                guard !seen[k0], Int(d[k0]) > thr else { continue }
                var bl = Blob()
                stack.removeAll(keepingCapacity: true)
                stack.append(k0)
                seen[k0] = true
                while let k = stack.popLast() {
                    let x = k % gw, y = k / gw
                    bl.area += 1
                    bl.sx += Double(x)
                    bl.sy += Double(y)
                    bl.minX = min(bl.minX, x); bl.maxX = max(bl.maxX, x)
                    bl.minY = min(bl.minY, y); bl.maxY = max(bl.maxY, y)
                    if bl.area > maxArea * 4 { continue }
                    for nb in [k - 1, k + 1, k - gw, k + gw] {
                        guard nb >= 0, nb < n, !seen[nb], Int(d[nb]) > thr else { continue }
                        let nx = nb % gw
                        guard abs(nx - x) <= 1, nx >= mx, nx < gw - mx, nb / gw >= my, nb / gw < gh - my else { continue }
                        seen[nb] = true
                        stack.append(nb)
                    }
                }
                count += 1
                if count > MotionTrigger.MAX_BLOBS_OLD {
                    tracksOld.removeAll()
                    return
                }
                guard bl.area >= 2, bl.area <= maxArea else { continue }
                let w = bl.maxX - bl.minX + 1, h = bl.maxY - bl.minY + 1
                let fill = Double(bl.area) / Double(w * h)
                guard Double(max(w, h)) / Double(min(w, h)) <= 3, fill >= 0.3 else { continue }
                let rx = bl.sx / Double(bl.area), ry = bl.sy / Double(bl.area)
                points.append(Point(f: fb, t: tb, x: rx + offX, y: ry + offY, a: Double(bl.area), fill: fill, moved: moved, rx: rx, ry: ry))
            }
        }
        /* 잇기 — 첫 길과 같다(직전 두 장면 안에 끝난 길 · 예상 자리에 가까움 · 넓이 3배 안) */
        let maxStep = Double(max(gw, gh)) * 0.06
        var used = [Bool](repeating: false, count: points.count)
        var kept: [[Point]] = []
        for var tr in tracksOld {
            guard let last = tr.last, fb - last.f <= 2 else { continue }
            var px = last.x, py = last.y
            if tr.count >= 2 {
                let prev = tr[tr.count - 2]
                let df = Double(max(1, last.f - prev.f))
                px += (last.x - prev.x) / df * Double(fb - last.f)
                py += (last.y - prev.y) / df * Double(fb - last.f)
            }
            var best = -1
            var bestD = maxStep * Double(fb - last.f)
            for (k, p) in points.enumerated() where !used[k] {
                let r = p.a / last.a
                guard r > 0.33, r < 3 else { continue }
                let dd = hypot(p.x - px, p.y - py)
                if dd <= bestD { bestD = dd; best = k }
            }
            if best >= 0 {
                used[best] = true
                tr.append(points[best])
            }
            kept.append(tr)
        }
        for (k, p) in points.enumerated() where !used[k] && kept.count < 80 { kept.append([p]) }
        tracksOld = kept
    }

    /// 공 끝의 까닭(Hit.strength) — 이어지지 않음(작아져 놓침) · 화면이 통째로 바뀜 · 덩어리가 넘침(그물이 흔들림)
    static let END_LOST = 0.0
    static let END_GLOBAL = 1.0
    static let END_NET = 2.0

    /// 따라가던 공을 여기서 끝낸다 — 마지막으로 본 시각으로 'end'
    private func endFollow(_ why: Double) -> Hit? {
        guard let fl = follow, let last = fl.last else { return nil }
        follow = nil
        return Hit(
            kind: "end", atSec: last.t, strength: why, length: fl.count, areaFirst: fl[0].a, areaLast: last.a,
            x: last.rx, y: last.ry, ballAt: fl[0].t
        )
    }

    /// 확실한 공 — 6장 넘게 이은 길이 투수 뒤면 0.35배 밑으로 줄고(포수 뒤면 2.5배 넘게 크고), 거의 직선으로 갈 때
    private func ballHit(fb: Int, receding: Bool, in tracks: [[Point]], strict: Bool = true) -> (Hit, [Point])? {
        /*
         * 길의 뒷부분만으로도 본다(2026-10-16) — 놓기 직전의 손 · 공 덩어리가 먼저 길을 시작해 공을 가져가면, 그 길은 손에서 공으로 꺾여
         * '직선' 문에서 떨어지고 공은 제 길을 못 만들었다(10-16 IMG_7873 6번 111km/h: 손 2장 → 공 4장, 꺾임 12칸).
         */
        let suffixes = tracks.lazy
            .filter { $0.count >= MotionTrigger.MIN_LENGTH && $0.last?.f == fb }
            .flatMap { tr in
                (0...(strict ? 0 : min(MotionTrigger.SUFFIX_MAX, tr.count - MotionTrigger.MIN_LENGTH))).lazy.map { Array(tr[$0...]) }
            }
        for tr in suffixes where tr.count <= MotionTrigger.MAX_HIT_LENGTH {
            let first = tr[0], last = tr[tr.count - 1]
            /* 빠진 장면이 많지 않게 · 처음 두 장 · 끝 두 장의 넓이 */
            guard last.f - first.f <= tr.count + 2 else { continue }
            let a0 = (tr[0].a + tr[1].a) / 2
            let a1 = (tr[tr.count - 1].a + tr[tr.count - 2].a) / 2
            var trend = 0
            for k in 1..<tr.count where receding ? tr[k].a <= tr[k - 1].a : tr[k].a >= tr[k - 1].a { trend += 1 }
            let wobble = MotionTrigger.wobble(tr)
            if tr.count == MotionTrigger.MIN_LENGTH {
                debug?("TRACK \(first.t) " + tr.map { String(format: "%.1f:%.1f:%.0f", $0.x, $0.y, $0.a) }.joined(separator: " ")
                       + String(format: " W=%.2f M=%.4f", wobble, tr.reduce(0, { $0 + $1.moved }) / Double(tr.count)))
            }
            guard Double(trend) >= 0.6 * Double(tr.count - 1), wobble <= MotionTrigger.MAX_WOBBLE else { continue }
            /*
             * 길 동안 화면이 통째로 움직였으면 공이 아니다 — 폰을 만짐 · 돌림(2026-10-08 맥에 연결해 본 헛것: 바뀐 칸 평균 1.9~3.2%,
             * 진짜 공 10개는 0.3~1.4%). 2026-10-14 부터 이 값은 밀림을 뺀 뒤라, 손에 든 폰의 흔들림만으로는 넘지 않는다
             */
            guard tr.reduce(0, { $0 + $1.moved }) / Double(tr.count) <= MotionTrigger.MAX_MOVED else { continue }
            /* 가운데 70% 에서 시작 — 수평 단계에서 릴리스 포인트를 가운데 표적에 맞춘다. 가장자리(발 · 바닥 · 그물 끝)의 헛것을 뺀다 */
            let fx = first.rx / Double(gw), fy = first.ry / Double(gh)
            guard fx >= 0.15, fx <= 0.85, fy >= 0.15, fy <= 0.85 else { continue }
            let ok = receding
                ? (a0 >= MotionTrigger.MIN_AREA && a1 <= MotionTrigger.SHRINK * a0)
                : (a1 >= MotionTrigger.MIN_AREA && a1 >= MotionTrigger.GROW * a0)
            guard ok else { continue }
            return (Hit(
                kind: "ball", atSec: first.t, strength: receding ? a0 / max(1, a1) : a1 / max(1, a0),
                length: tr.count, areaFirst: a0, areaLast: a1, x: first.rx, y: first.ry
            ), tr)
        }
        return nil
    }

    /// 앞 장면(prev)에서 이 장면(cur)으로 화면이 밀린 만큼(줄인 칸, 정수) — cur(x, y) ≈ prev(x + dx, y + dy). 가운데 80% 를 4칸마다 짚어
    /// 차이 합이 가장 작은 자리를 2칸 걸음 → 그 둘레 1칸으로 찾는다(장면당 견줌 90번쯤 × 5천 칸). 돌림 · 앞뒤 움직임은 못 뺀다 — 그것은
    /// 그대로 남아 MAX_MOVED 가 거른다. 0 과 2% 안으로 같으면 0 — 삼각대 위 무늬 없는 화면이 1칸씩 떨지 않게.
    private static func shiftOf(prev: [UInt8], cur: [UInt8], gw: Int, gh: Int) -> (Int, Int) {
        let r = MotionTrigger.SHIFT_MAX
        let x0 = max(r, gw / 10), x1 = gw - x0, y0 = max(r, gh / 10), y1 = gh - y0
        guard x1 > x0, y1 > y0, prev.count == cur.count else { return (0, 0) }
        return prev.withUnsafeBufferPointer { p -> (Int, Int) in
            cur.withUnsafeBufferPointer { q -> (Int, Int) in
                func cost(_ dx: Int, _ dy: Int) -> Int {
                    var sum = 0
                    for j in Swift.stride(from: y0, to: y1, by: 4) {
                        let rq = j * gw, rp = (j + dy) * gw + dx
                        for i in Swift.stride(from: x0, to: x1, by: 4) {
                            sum += abs(Int(q[rq + i]) - Int(p[rp + i]))
                        }
                    }
                    return sum
                }
                let zero = cost(0, 0)
                var bx = 0, by = 0, bestC = zero
                for dy in Swift.stride(from: -r, through: r, by: 2) {
                    for dx in Swift.stride(from: -r, through: r, by: 2) where dx != 0 || dy != 0 {
                        let c = cost(dx, dy)
                        if c < bestC { bestC = c; bx = dx; by = dy }
                    }
                }
                let cx = bx, cy = by
                for dy in (cy - 1)...(cy + 1) where abs(dy) <= r {
                    for dx in (cx - 1)...(cx + 1) where abs(dx) <= r && (dx != cx || dy != cy) {
                        let c = cost(dx, dy)
                        if c < bestC { bestC = c; bx = dx; by = dy }
                    }
                }
                return Double(bestC) >= 0.98 * Double(zero) ? (0, 0) : (bx, by)
            }
        }
    }

    /// 자리(x, y)를 장면 차례에 맞춘 직선에서 벗어난 정도(제곱평균)
    private static func wobble(_ tr: [Point]) -> Double {
        let n = Double(tr.count)
        let fs = tr.map { Double($0.f) }
        let mf = fs.reduce(0, +) / n
        let vf = fs.reduce(0) { $0 + ($1 - mf) * ($1 - mf) }
        guard vf > 0 else { return 0 }
        var sum = 0.0
        for coord in [tr.map(\.x), tr.map(\.y)] {
            let mv = coord.reduce(0, +) / n
            var cov = 0.0
            for k in 0..<tr.count { cov += (fs[k] - mf) * (coord[k] - mv) }
            let b = cov / vf
            for k in 0..<tr.count {
                let r = coord[k] - (mv + b * (fs[k] - mf))
                sum += r * r
            }
        }
        return (sum / n).squareRoot()
    }

    /*
     * 움직임(예전 알아채기) — 볼 자리의 움직임 세기가 0.35초 넘게 조용하다가 평소의 3배(그리고 +4) 넘게 커지면. 투수의 와인드업에
     * 먼저 반응한다. 이것만으로는 공인지 모른다 — 사이트가 화면에 띄우지 않고 클립을 재 보고, 공이 없으면 조용히 넘긴다.
     */
    private var spreads: [Double] = []
    private var baseline = 0.0
    private var lastAbove = -Double.infinity
    private var lastMotion = -Double.infinity
    private var motionQuietSince = -Double.infinity

    private func motionHit(energy: Double, t: Double) -> Hit? {
        if baseline == 0 { baseline = max(0.5, energy) }
        let threshold = max(baseline * 3, baseline + 4)
        guard energy > threshold else {
            baseline = baseline * 0.97 + energy * 0.03
            return nil
        }
        defer { lastAbove = t }
        guard t - lastAbove >= 0.35, t - lastMotion >= 1.5, t - motionQuietSince >= 0.5,
              t - lastHit >= MotionTrigger.MOTION_AFTER_BALL
        else { return nil }
        /*
         * 바뀐 곳이 화면 곳곳에 퍼졌으면(4×4 칸 중 6칸 넘게) 폰이 흔들린 것 — 손에 든 폰은 5초마다 이렇게 울려 사이트가 그때마다 4~6초씩
         * 재 보다 '카메라 흔들림'으로 버렸고, 그새 진짜 공이 '계산이 밀려 건너뜀'이 될 수 있었다. 삼각대 위 와인드업은 0.8~4.1칸,
         * 손에 든 폰은 7~14칸이었다(2026-10-08 폰 기록 · 19개 영상)
         */
        let spread = spreads.isEmpty ? 0 : spreads.reduce(0, +) / Double(spreads.count)
        guard spread < MotionTrigger.MOTION_MAX_SPREAD else { return nil }
        lastMotion = t
        return Hit(
            kind: "motion", atSec: t, strength: energy / max(0.5, baseline), length: 0, areaFirst: 0, areaLast: 0, x: 0, y: 0,
            spread: spread
        )
    }
}
// BALL_TRIGGER_END

// BALL_NET_BEGIN — 학습 모델 공 알림(docs/velocity/redesign/SPEC-detect.md). 맥 시험대(scripts/velocity-lab/ball-trigger --net)가 이 구간을 그대로 떼어 쓴다.
import Accelerate
import CoreML
import CoreMedia
import QuartzCore

/// 폰 안 공 알림(학습 모델, SPEC-detect) — 카메라 장면(가로 밝기 면 · 화면에는 시계 방향으로 돌려 세움)을 사이트 훑기와 같은 입력으로 —
/// 세로 416×736(netInputSize), 연속 세 장면 밝기 0~1 — 장면 둘에 하나(30Hz) 모델에 넣고, 사이트 findThrowRun(lib/velocity-engine/ball-net.ts)과
/// 같은 묶음 규칙으로 '날아가는 공'이면 알린다. 10-23 세션 녹화(배운 적 없는 날)에서 던짐 19/19 · 헛 알림 분당 0.8 · 지연 가운데 0.08초(맥 시험대).
/// 모델은 services/velocity-detector/train.py::export_coreml 이 만든 BallNet(mlprogram · fp16, 110KB) — 앱 안 BallNet.mlmodelc.
import Foundation
import Accelerate

// The input is the camera's unrotated (landscape) luma plane.
// Nothing in search or tracking uses fitted speed, recording IDs or metadata about the pitch.
final class WideSearch {
    struct Spot {
        let x: Double, y: Double, d: Double, t: Double, score: Double
    }
    struct Chain {
        let first: Spot
        var last: Spot
        var count: Int
        var confidence: Double
        var vx: Double = 0, vy: Double = 0
    }
    private let w = 960, h = 540
    private var reduced = [UInt8](repeating: 0, count: 960*540)
    private var history = [[UInt8]]()
    private var mask = [UInt8](repeating: 0, count: 960*540)
    private var queue = [Int]()
    private var paths = [Chain]()
    private var stamp = -Double.infinity

    func reset() {
        history.removeAll()
        paths.removeAll()
        stamp = -.infinity
    }

    // A full-frame temporal pass. Reject static white paint and large, bright body regions.
    func scan(_ luma: UnsafePointer<UInt8>, stride: Int, time t: Double) -> Chain? {
        if t <= stamp || t - stamp > 0.090 { reset() }
        stamp = t
        var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: luma), height:2160,width:3840,rowBytes:stride)
        let status = reduced.withUnsafeMutableBytes { b -> vImage_Error in
            var dst = vImage_Buffer(data:b.baseAddress,height:540,width:960,rowBytes:960)
            return vImageScale_Planar8(&src,&dst,nil,vImage_Flags(kvImageNoFlags))
        }
        guard status == kvImageNoError else { return nil }
        defer {
            if history.count >= 5 { history.removeFirst() }
            history.append(reduced)
        }
        guard history.count >= 3 else { return nil }
        let old = history[0], past = history[history.count-3]
        var bright = 0
        for i in 0..<reduced.count {
            let v = Int(reduced[i])
            let active = v >= 139 && v - Int(min(old[i],past[i])) >= 23
            mask[i] = active ? 1 : 0
            if active { bright += 1 }
        }
        if bright > mask.count/10 { paths.removeAll(); return nil }
        var spots = [Spot]()
        for i in 0..<mask.count where mask[i] != 0 {
            var left = w, top = h, right = 0, bottom = 0
            var sx = 0, sy = 0, peak = 0
            queue.removeAll(keepingCapacity:true)
            mask[i] = 0
            queue.append(i)
            var j = 0
            while j < queue.count {
                let a = queue[j], x = a%w, y = a/w
                j += 1
                left = min(left,x); top = min(top,y); right = max(right,x); bottom = max(bottom,y)
                sx += x; sy += y; peak = max(peak,Int(reduced[a]))
                if x > 0 && mask[a-1] != 0 { queue.append(a-1); mask[a-1]=0 }
                if x+1 < w && mask[a+1] != 0 { queue.append(a+1); mask[a+1]=0 }
                if y > 0 && mask[a-w] != 0 { queue.append(a-w); mask[a-w]=0 }
                if y+1 < h && mask[a+w] != 0 { queue.append(a+w); mask[a+w]=0 }
            }
            let a = right-left+1, b = bottom-top+1
            guard j >= 7, min(a,b)>=3, max(a,b)<=26, min(a,b)*2>=max(a,b), j*3>=a*b, peak>=160 else { continue }
            let score = Double(j)/Double(a*b)+Double(min(a,b))/Double(max(a,b))+Double(peak)/255
            let spot = Spot(x:4*Double(sx)/Double(j)+1.5, y:4*Double(sy)/Double(j)+1.5,
                            d:4*sqrt(4*Double(j)/Double.pi),t:t,score:score)
            spots.append(spot)
        }
        paths.removeAll { t-$0.last.t > 0.052 || t-$0.first.t > 0.32 }
        var next = [Chain]()
        for s in spots.sorted(by: {$0.score > $1.score}).prefix(24) {
            var best = Chain(first:s,last:s,count:1,confidence:s.score)
            for p in paths {
                let dt = t-p.last.t
                let dist = hypot(s.x-p.last.x,s.y-p.last.y)
                guard dt > 0, dist >= 1.8, dist <= max(16,p.last.d*1.6)*dt*60,
                      s.d > p.last.d*0.42, s.d < p.last.d*1.28 else { continue }
                let vx = (s.x-p.last.x)/dt, vy = (s.y-p.last.y)/dt
                let delta = hypot(vx-p.vx,vy-p.vy)*dt
                let age = t-p.first.t
                let rate = (1/s.d-1/p.first.d)/age
                guard dist <= max(10,p.last.d*0.88)*dt*60, s.d < p.last.d*1.13,
                      p.count < 2 || (delta < max(6,p.last.d*0.34) && vx*p.vx+vy*p.vy > -4000),
                      age < 0.045 || (rate>0.039 && rate<0.365) else { continue }
                let q = p.confidence + s.score - 1.6*abs(log(s.d/p.last.d)) - 0.3*dist/p.last.d
                    - (p.count<2 ? 0 : delta/p.last.d) - 0.45*max(0,dt*60-1)
                if q > best.confidence { best = Chain(first:p.first,last:s,count:p.count+1,confidence:q,vx:vx,vy:vy) }
            }
            if best.count>1 || s.d>=24 { next.append(best) }
        }
        paths.append(contentsOf:next)
        return next.filter { p in
            // Only lock on tracks inside the native central speed window.
            (960..<2880).contains(p.first.x) && (540..<1620).contains(p.first.y) &&
            p.count >= 4 && p.first.d >= 24 && p.last.d < p.first.d*0.84 &&
                hypot(p.last.x-p.first.x,p.last.y-p.first.y) > max(12,p.first.d*0.42)
        }.max(by: {$0.confidence < $1.confidence})
    }
}
import Foundation

// Track the moving patch at native resolution. Only the search pass is downsampled.
// Camera coordinates stay fixed even when the tracking window moves.
final class WideTracker {
    typealias Spot = WideSearch.Spot
    private let search = WideSearch()
    private var points = [Spot]()
    private var origin: Spot?
    private var notified = false
    private var quiet = -Double.infinity
    private var stamp = -Double.infinity
    private static let rays: [(Double,Double)] = (0..<32).map { i in
        let a = Double(i)*Double.pi/16
        return (cos(a),sin(a))
    }
    func reset() {
        search.reset()
        points.removeAll()
        origin = nil
        notified = false
        quiet = -.infinity
        stamp = -.infinity
    }

    private func refine(_ data: UnsafePointer<UInt8>, stride: Int, near s: Spot) -> Spot? {
        var x = s.x, y = s.y, radius = s.d/2
        var quality = 0.0
        for _ in 0..<3 {
            guard radius >= 4, radius <= 49, min(x,y,3839-x,2159-y)>radius*2+4 else { return nil }
            var edges = [(Double,Double,Double)]()
            for (u,v) in Self.rays {
                var best = 0.0, distance = 0.0
                for j in max(2,Int(radius*0.46))...Int(radius*1.78+1) {
                    let r = Double(j)
                    let a = data[Int(y+(r-2)*v+0.5)*stride+Int(x+(r-2)*u+0.5)]
                    let b = data[Int(y+(r+2)*v+0.5)*stride+Int(x+(r+2)*u+0.5)]
                    if a < 135 || Int(a)-Int(b)<22 { continue }
                    let ratio = (r-radius)/radius
                    let score = Double(Int(a)-Int(b))/(1+3*ratio*ratio)
                    if score>best { best=score; distance=r }
                }
                if best>18 { edges.append((u,v,distance)) }
            }
            guard edges.count>=17 else { return nil }
            let r = edges.map{$0.2}.sorted()[edges.count/2]
            var dx=0.0,dy=0.0
            for (u,v,d) in edges {
                dx += (d-r)*u; dy += (d-r)*v
            }
            dx *= 2/Double(edges.count); dy *= 2/Double(edges.count)
            let good = edges.filter { abs($0.2-r-dx*$0.0-dy*$0.1) <= max(1.7,r*0.16) }
            guard good.count>=14 else { return nil }
            quality = Double(good.count)/32
            x += dx; y += dy; radius=r
        }
        guard quality>=0.59, radius>=4, radius<49, hypot(x-s.x,y-s.y)<s.d*0.68,
              min(x,y,3839-x,2159-y) >= 0,
              data[Int(y.rounded())*stride+Int(x.rounded())]>=138 else { return nil }
        return Spot(x:x,y:y,d:radius*2,t:s.t,score:quality)
    }

    // Reacquire across short gaps and stop at a discontinuity or after a pitch.
    func feed(_ data: UnsafePointer<UInt8>, stride: Int, t: Double) -> [Spot]? {
        guard stride >= 3840, t.isFinite else { return nil }
        if t <= stamp || t-stamp > 0.09 { reset() }
        stamp=t
        let candidate = search.scan(data,stride:stride,time:t)
        if let prev = points.last, t-prev.t>0.084 || t-(origin?.t ?? t)>0.65 {
            points.removeAll()
            origin=nil
            notified=false
        }
        if points.isEmpty && t < quiet { return nil }
        var guess: Spot?
        if let prev=points.last {
            let a=points[max(0,points.count-4)]
            let delta=t-prev.t
            let k = a.t<prev.t ? delta/(prev.t-a.t) : 0
            let d = max(8,prev.d/(1+0.16*delta*prev.d))
            let x = prev.x + (prev.x-a.x)*k*d/a.d
            let y = prev.y + (prev.y-a.y)*k*d/a.d
            guess=Spot(x:x,y:y,d:d,t:t,score:0)
            if let c=candidate, hypot(c.last.x-x,c.last.y-y)<max(10,prev.d*0.68) {
                guess=c.last
            }
        } else if let c=candidate {
            guess=c.last
        }
        guard let g=guess,let p=refine(data,stride:stride,near:g) else { return nil }
        if let prev=points.last {
            let delta=t-prev.t
            guard hypot(prev.x-p.x,prev.y-p.y) < max(14,prev.d)*60*delta,
                  p.d < 1.28*prev.d, p.d>prev.d*0.43 else { return nil }
        } else {
            origin=candidate?.first
        }
        points.append(p)
        guard let first=origin,let start=points.first,points.count>=5,
              p.d < first.d*0.88, hypot(p.x-start.x,p.y-start.y)>=12,
              !notified,t>=quiet else { return nil }
        return [first]+points
    }
    func confirm(_ t: Double) {
        quiet=t+1.2
        notified=true
    }
}

import Foundation
import Accelerate

// Bound luma history to three frames and a short list of small, aligned 1:1 patches.
// All input is unrotated 3840x2160 NV12. No sample buffer survives the feed call.
final class PitchPatches {
    private struct Sample {
        let t:Double, x:Int, y:Int, bytes:Data, separation:Double
    }
    private struct Location {let t:Double, x:Int, y:Int}
    private let lock = NSLock()
    private var recent = [Sample]()
    private var images = [[UInt8]](repeating:[],count:3)
    private var times = [Double](repeating:-.infinity,count:3)
    private var cursor=0
    private var last:Location?
    func reset() {
        times = [Double](repeating:-.infinity,count:3)
        last=nil
        cursor=0
        lock.lock();recent.removeAll();lock.unlock()
    }
    private func patch(_ ptr: UnsafePointer<UInt8>, _ stride:Int, _ t:Double, _ p:Location) -> Sample? {
        guard abs(t-p.t)<=0.051 else {return nil}
        let col=p.y, row=1080-p.x-192
        var src=vImage_Buffer(data:UnsafeMutableRawPointer(mutating:ptr.advanced(by:row*stride+col)),height:192,width:192,rowBytes:stride)
        var bytes=Data(count:192*192)
        let status=bytes.withUnsafeMutableBytes { out -> vImage_Error in
            var dst=vImage_Buffer(data:out.baseAddress,height:192,width:192,rowBytes:192)
            return vImageRotate90_Planar8(&src,&dst,UInt8(kRotate90DegreesClockwise),0,0)
        }
        guard status==kvImageNoError else {return nil}
        return Sample(t:t,x:p.x,y:p.y,bytes:bytes,separation:abs(t-p.t))
    }
    func feed(_ input:UnsafePointer<UInt8>,stride:Int,t:Double,hit:BallNetTrigger.Hit?) {
        guard stride>=3840, t.isFinite else {return}
        let ptr=input.advanced(by:540*stride+960)
        var updates=[Sample]()
        if let h=hit,h.t==t,h.score>=0.15,h.d>1.5,h.d<29,h.x.isFinite,h.y.isFinite,
           h.x>=104,h.x<=312,h.y>=184,h.y<=552 {
            let p=Location(t:t,x:max(0,min(888,Int(((Double(h.x)-104)*1080/208).rounded())-96)),
                           y:max(0,min(1728,Int(((Double(h.y)-184)*1920/368).rounded())-96)))
            last=p
            for i in 0..<3 where t-times[i]<=0.051 {
                let dt=times[i]
                let item=images[i].withUnsafeBufferPointer{patch($0.baseAddress!,1920,dt,p)}
                if let item {updates.append(item)}
            }
        }
        if let p=last, let current=patch(ptr,stride,t,p) {updates.append(current)}
        if images[cursor].isEmpty {images[cursor]=Array(repeating:0,count:1920*1080)}
        images[cursor].withUnsafeMutableBytes { b in
            for row in 0..<1080 {memcpy(b.baseAddress!.advanced(by:row*1920),ptr.advanced(by:row*stride),1920)}
        }
        times[cursor]=t;cursor=(cursor+1)%3
        lock.lock();defer {lock.unlock()}
        recent.removeAll { t-$0.t>4 }
        for item in updates {
            if let j=recent.lastIndex(where:{$0.t==item.t}) {
                if item.separation<recent[j].separation {recent[j]=item}
            } else {recent.append(item)}
        }
        if recent.count>240 {recent.removeFirst(recent.count-240)}
    }
    func packet(start:Double,end:Double,event:Double) -> [[Any]] {
        lock.lock()
        let rows=recent.filter{$0.t>=start && $0.t<end && $0.t>=event-0.16 && $0.t<=event+0.52}
        lock.unlock()
        guard (10...44).contains(rows.count) else {return []}
        return rows.sorted{$0.t<$1.t}.map{[$0.t-start,$0.x,$0.y,$0.bytes.base64EncodedString()] as [Any]}
    }
}

final class BallNetTrigger {
    let patches = PitchPatches()
    var wideTracker: WideTracker?
    private var pendingTrack: Alert?
    // A late, small-ball alert can clip the first usable frames. Only move the
    // time of an already accepted 4K event. Do not emit alerts or change scores.
    private func alignedStart(_ alert: Alert) -> Alert {
        let end = alert.first
        guard alert.n >= Self.runMinHits, end.d > 0, end.d < 5,
              alert.last.d <= end.d * 1.25, alert.last.t - end.t <= 0.15 else { return alert }
        let history = hits(from: max(cooldownUntil, end.t-0.50), to: end.t-0.15)
        let early = history.filter { h in
            h.score >= Self.threshold && h.d >= max(6, end.d * 2) && h.d < 19 &&
            h.x > 135 && h.x < 281 && h.y > 286 && h.y < 449
        }
        var match: Hit?
        for (a,b) in zip(early,early.dropFirst()) {
            let dt = b.t - a.t
            let dx = b.x-a.x, dy = b.y-a.y
            let range = hypot(dx,dy)
            let distance = hypot(end.x-a.x,end.y-a.y)
            guard dt >= 0.015, dt <= 0.075, max(a.score,b.score) >= 0.60,
                  b.d >= 0.45*a.d, b.d <= 1.35*a.d,
                  range >= 2, range < a.d*2, distance >= a.d, distance <= 5*a.d,
                  dx*(end.x-a.x) + dy*(end.y-a.y) > 0,
                  hypot(end.x-b.x,end.y-b.y) < distance else { continue }
            let support = history.contains { p in
                let lead = a.t-p.t
                return lead >= 0.015 && lead <= 0.075 && p.score >= 0.20 &&
                    p.d >= a.d && p.d <= 2.5*a.d &&
                    hypot(p.x-a.x,p.y-a.y) < 2.5*a.d &&
                    (a.x-p.x)*dx + (a.y-p.y)*dy > 0
            }
            guard support else { continue }
            if let previous = match, a.t-previous.t > 0.075 { return alert }
            if match == nil { match = a }
        }
        guard let first = match else { return alert }
        return Alert(atSec:first.t, n:alert.n, first:first, last:alert.last)
    }

    private func globalHit(_ p: Hit) -> Hit {
        Hit(t:p.t, x:104+p.x/2, y:184+p.y/2, d:p.d/2, score:p.score)
    }
    struct Hit { let t: Double; let x: Float; let y: Float; let d: Float; let score: Float }
    struct Alert { let atSec: Double; let n: Int; let first: Hit; let last: Hit }

    /// 클립에 싣는 후보(DualClip.hits)의 약속 판 — 줄 모양(시각 · x · y · d · 점수)이나 좌표 뜻이 바뀌면 올린다
    static let hitsSchema = 1
    /// 모델 입력 크기(세로) — 후보 좌표의 기준. 인스턴스 inW · inH 와 같다
    static let inputW = 416, inputH = 736
    /**
     * 후보 버퍼(2026-10-25 설계안 작업 B) — 알림(Alert)은 묶음의 첫 표본 하나만 알려 그 뒤 날아가는 공의 자리를 엔진이 받지 못했다. 모델이 낸 봉우리를
     * PTS 열쇠로 이만큼 쥐고 있다가, 클립을 자를 때 그 구간(알림 전후 모두)을 통째로 싣는다(hits(from:to:)). 낮은 점수도 keepHitsMinScore 까지 —
     * 엔진(net-flight.ts)이 센 점(0.5) 사이를 약한 점(0.3)으로 잇는다. 세션을 새로 켜면(reset) 비운다 — 지난 세션 후보가 섞이지 않게.
     */
    static let keepHitsSec = 10.0
    static let keepHitsMinScore: Float = 0.1
    private let hitLock = NSLock()
    private var recentHits: [Hit] = []

    /// 사이트와 같은 값(ball-net.ts)
    static let threshold: Float = 0.5
    static let runGapSec = 0.45
    static let runMinMovePxPerSec: Float = 30
    static let runMinMoveFloorPx: Float = 2
    static let runMinHits = 3
    /// 한 공에 알림 하나 — 알린 뒤 이만큼은 새 묶음을 안 받는다(공이 받는 면에 닿는 0.6초 + 여유)
    static let cooldownSec = 1.2

    let inW = 416, inH = 736
    private let model: MLModel
    private let input: MLMultiArray
    /// 세 장면 고리(세로 0~1) · 그 시각 — 장면이 빠지면(1.5장 넘게 벌어지면) 비우고 다시 모은다(모델은 이어진 세 장면을 배웠다)
    private var ring: [[Float]]
    private var ringT: [Double] = []
    private var head = 0
    private var land: [UInt8]
    private var port: [UInt8]
    private var frames = 0
    private var run: [Hit] = []
    private var cooldownUntil = -Double.infinity
    /// 모델 한 번 시간(ms) 합 · 횟수
    private(set) var predictMs = 0.0
    private(set) var predicts = 0

    /// 앱 안 모델(BallNet.mlmodelc — native/modules/dual-camera/ios, podspec resources). 못 읽으면 nil(알림 없이 지금처럼)
    static func bundled() -> BallNetTrigger? {
        let url = Bundle(for: BallNetTrigger.self).url(forResource: "BallNet", withExtension: "mlmodelc")
            ?? Bundle.main.url(forResource: "BallNet", withExtension: "mlmodelc")
        guard let url else { return nil }
        return try? BallNetTrigger(modelURL: url)
    }

    init(modelURL: URL) throws {
        let cfg = MLModelConfiguration()
        cfg.computeUnits = .all
        model = try MLModel(contentsOf: modelURL, configuration: cfg)
        input = try MLMultiArray(shape: [1, 3, NSNumber(value: inH), NSNumber(value: inW)], dataType: .float32)
        ring = Array(repeating: [Float](repeating: 0, count: inW * inH), count: 3)
        land = [UInt8](repeating: 0, count: inW * inH)
        port = [UInt8](repeating: 0, count: inW * inH)
    }

    /// 새로 켤 때 — 지난 장면 · 묶음 · 후보 버퍼를 버린다
    func reset() {
        pendingTrack = nil
        patches.reset()
        wideTracker?.reset()
        ringT = []
        head = 0
        run = []
        frames = 0
        cooldownUntil = -.infinity
        hitLock.lock()
        recentHits = []
        hitLock.unlock()
    }

    /// 후보 버퍼에 넣고 오래된 것은 비운다(공 찾기 줄에서)
    private func remember(_ h: Hit) {
        guard h.score >= Self.keepHitsMinScore else { return }
        hitLock.lock()
        recentHits.append(h)
        let floor = h.t - Self.keepHitsSec
        if let first = recentHits.first, first.t < floor { recentHits.removeAll { $0.t < floor } }
        hitLock.unlock()
    }

    /// [from, to] 구간의 후보(PTS 시각순) — 클립을 자르는 줄(clipQueue)에서 부른다
    func hits(from: Double, to: Double) -> [Hit] {
        hitLock.lock()
        defer { hitLock.unlock() }
        return recentHits.filter { $0.t >= from && $0.t <= to }
    }

    /// 가로 밝기 면(w × h) → 가로 inH × inW 로 줄이고(vImage) 시계 방향으로 돌려 세로 inW × inH, 0~1 로 고리 칸에
    private func shrink(_ luma: UnsafePointer<UInt8>, _ w: Int, _ h: Int, _ stride: Int, into slot: Int) {
        land.withUnsafeMutableBytes { lb in
            port.withUnsafeMutableBytes { pb in
                var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: luma), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: stride)
                var dl = vImage_Buffer(data: lb.baseAddress, height: vImagePixelCount(inW), width: vImagePixelCount(inH), rowBytes: inH)
                var dp = vImage_Buffer(data: pb.baseAddress, height: vImagePixelCount(inH), width: vImagePixelCount(inW), rowBytes: inW)
                vImageScale_Planar8(&src, &dl, nil, vImage_Flags(kvImageNoFlags))
                vImageRotate90_Planar8(&dl, &dp, UInt8(kRotate90DegreesClockwise), 0, vImage_Flags(kvImageNoFlags))
            }
        }
        let n = vDSP_Length(inW * inH)
        var k: Float = 1 / 255
        ring[slot].withUnsafeMutableBufferPointer { out in
            vDSP_vfltu8(port, 1, out.baseAddress!, 1, n)
            vDSP_vsmul(out.baseAddress!, 1, &k, out.baseAddress!, 1, n)
        }
    }

    private func detect(t: Double) -> Hit? {
        let n = inW * inH
        let p = input.dataPointer.assumingMemoryBound(to: Float.self)
        for c in 0..<3 {
            let slot = (head + c) % 3  // 가장 오래된 장면부터(t−2 · t−1 · t)
            ring[slot].withUnsafeBufferPointer { p.advanced(by: c * n).update(from: $0.baseAddress!, count: n) }
        }
        let t0 = CACurrentMediaTime()
        guard let out = try? model.prediction(from: MLDictionaryFeatureProvider(dictionary: ["frames": MLFeatureValue(multiArray: input)])),
              let hs = out.featureValue(for: "heat_size")?.multiArrayValue
        else { return nil }
        predictMs += (CACurrentMediaTime() - t0) * 1000
        predicts += 1
        let hh = hs.shape[2].intValue, hw = hs.shape[3].intValue, plane = hh * hw
        var best = -Float.infinity, bi = 0
        func at(_ i: Int) -> Float {
            hs.dataType == .float32 ? hs.dataPointer.assumingMemoryBound(to: Float.self)[i] : hs[i].floatValue
        }
        for i in 0..<plane { let v = at(i); if v > best { best = v; bi = i } }
        let iy = bi / hw, ix = bi - iy * hw
        return Hit(t: t, x: (Float(ix) + 0.5) * 4, y: (Float(iy) + 0.5) * 4, d: exp(at(plane + bi)), score: 1 / (1 + exp(-best)))
    }

    /// 카메라 장면 하나(60fps)
    func feed(_ sampleBuffer: CMSampleBuffer) -> Alert? {
        guard let px = CMSampleBufferGetImageBuffer(sampleBuffer) else { return nil }
        let t = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
        CVPixelBufferLockBaseAddress(px, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(px, .readOnly) }
        guard CVPixelBufferGetPlaneCount(px) >= 1, let base = CVPixelBufferGetBaseAddressOfPlane(px, 0) else { return nil }
        return feed(luma: base.assumingMemoryBound(to: UInt8.self), width: CVPixelBufferGetWidthOfPlane(px, 0),
                    height: CVPixelBufferGetHeightOfPlane(px, 0), stride: CVPixelBufferGetBytesPerRowOfPlane(px, 0), t: t)
    }

    /// 장면 하나(60fps) — 둘에 하나만 모델에 넣는다. 알릴 공이면 Alert(시각 = 묶음의 첫 표본)
    func feed(luma: UnsafePointer<UInt8>, width: Int, height: Int, stride: Int, t: Double) -> Alert? {
        if let tracker = wideTracker {
            guard width == 3840, height == 2160, stride >= width, t.isFinite else { return nil }
            if let last = ringT.last, t <= last || t-last > 0.09 { reset() }
            // Keep BallNet's native-pixel center context, including frames before the wide trigger.
            let center = feedNet(luma: luma.advanced(by: 540*stride+960), width: 1920, height: 1080, stride: stride, t: t, centered: true)
            patches.feed(luma,stride:stride,t:t,hit:hits(from:t,to:t).last)
            let track = tracker.feed(luma,stride:stride,t:t)
            guard t >= cooldownUntil else { return nil }
            // Preserve the original model's time anchor when it forms a compact flight.
            // Otherwise allow the independent tracker to rescue a low-score pitch.
            if let accepted = center {
                let c = alignedStart(accepted)
                pendingTrack = nil
                run.removeAll()
                cooldownUntil = t + Self.cooldownSec
                tracker.confirm(t)
                return c
            }
            if pendingTrack == nil, let track, let first = track.first {
                let matches = hits(from: first.t-0.035, to: t).filter { h in
                    h.score >= 0.20 && track.contains { p in
                        abs(p.t-h.t) <= 0.035 &&
                        hypot((2159-p.y)-Double(h.x)*2160/416, p.x-Double(h.y)*3840/736) < max(20,p.d)
                    }
                }
                if matches.count >= 2, let a = matches.first, let b = matches.last {
                    pendingTrack = Alert(atSec:first.t, n:matches.count, first:a, last:b)
                }
            }
            guard let c = pendingTrack, t-c.atSec >= 0.22 else { return nil }
            pendingTrack = nil
            run.removeAll()
            cooldownUntil = t + Self.cooldownSec
            tracker.confirm(t)
            return c
        }
        return feedNet(luma:luma,width:width,height:height,stride:stride,t:t,centered:false)
    }

    private func feedNet(luma: UnsafePointer<UInt8>, width: Int, height: Int, stride: Int, t: Double, centered: Bool) -> Alert? {
        if let last = ringT.last, t - last > 1.5 / 60 { ringT = []; head = 0 }
        let slot = ringT.count < 3 ? ringT.count : head
        shrink(luma, width, height, stride, into: slot)
        if ringT.count < 3 { ringT.append(t) } else { ringT.removeFirst(); ringT.append(t); head = (head + 1) % 3 }
        frames += 1
        guard ringT.count == 3, frames % 2 == 0, let h = detect(t: t) else { return nil }
        if centered {
            remember(globalHit(h))
        } else {
            remember(h)
        }
        if let last = run.last, t - last.t > Self.runGapSec { run = [] }
        guard h.score >= Self.threshold, t >= cooldownUntil else { return nil }
        if let p = run.last {
            let dt = Float(h.t - p.t)
            let moved = hypot(h.x - p.x, h.y - p.y) >= max(Self.runMinMoveFloorPx, Self.runMinMovePxPerSec * dt)
            if moved && h.d <= p.d * 1.35 { run.append(h) } else { run = [h] }
        } else {
            run = [h]
        }
        guard run.count >= Self.runMinHits else { return nil }
        if centered {
            let first = run[0]
            run.removeFirst()
            guard h.t-first.t <= 0.15 else { return nil }
            return Alert(atSec:first.t,n:Self.runMinHits,first:globalHit(first),last:globalHit(h))
        }
        let a = Alert(atSec: run[0].t, n: run.count, first: run[0], last: h)
        run = []
        cooldownUntil = t + Self.cooldownSec
        return a
    }
}
// BALL_NET_END
