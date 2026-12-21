Pod::Spec.new do |s|
  s.name           = 'DualCamera'
  s.version        = '1.0.0'
  s.summary        = '구속 측정 카메라(불펜로그)'
  s.description    = '구속 측정 카메라 — 이어 녹화 · 던짐 알아채기 · 클립 자르기'
  s.author         = 'Bullpen Log'
  s.homepage       = 'https://bullpen-log.vercel.app'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
  }

  s.public_header_files = 'SinkerBox.h'
  s.private_header_files = 'BoxTrack.hpp'
  s.libraries = 'c++'
  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
  # 학습 모델 공 알림(BallNetTrigger) — xcrun coremlcompiler compile BallNet.mlpackage . --platform iOS --deployment-target 16.4 로 만든 것
  s.resources = ['BallNet.mlmodelc']
end
