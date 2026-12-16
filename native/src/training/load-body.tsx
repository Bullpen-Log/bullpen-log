import { Image, View, type ImageSourcePropType } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import type { LoadLevel, TrainingLoadReport } from '@/lib/report/training-load-report';

// Fixed orthographic front/back renders of public/models/body-full.glb. Geometry,
// mask coordinates and attribution ship together in assets/training/load-body.
type Layer = {
  rect: [number, number, number, number];
} & Record<Exclude<LoadLevel, 'unknown'>, ImageSourcePropType>;

const layers: Record<string, Layer> = {
  가슴: {
    rect: [139, 157, 603, 99],
    normal: require('../../assets/training/load-body/chest-normal.png'),
    elevated: require('../../assets/training/load-body/chest-elevated.png'),
    high: require('../../assets/training/load-body/chest-high.png'),
  },
  어깨: {
    rect: [121, 149, 658, 72],
    normal: require('../../assets/training/load-body/shoulder-normal.png'),
    elevated: require('../../assets/training/load-body/shoulder-elevated.png'),
    high: require('../../assets/training/load-body/shoulder-high.png'),
  },
  삼두: {
    rect: [122, 188, 658, 109],
    normal: require('../../assets/training/load-body/triceps-normal.png'),
    elevated: require('../../assets/training/load-body/triceps-elevated.png'),
    high: require('../../assets/training/load-body/triceps-high.png'),
  },
  이두: {
    rect: [118, 194, 664, 119],
    normal: require('../../assets/training/load-body/biceps-normal.png'),
    elevated: require('../../assets/training/load-body/biceps-elevated.png'),
    high: require('../../assets/training/load-body/biceps-high.png'),
  },
  등: {
    rect: [145, 145, 609, 245],
    normal: require('../../assets/training/load-body/back-normal.png'),
    elevated: require('../../assets/training/load-body/back-elevated.png'),
    high: require('../../assets/training/load-body/back-high.png'),
  },
  견갑: {
    rect: [140, 115, 619, 167],
    normal: require('../../assets/training/load-body/scapula-normal.png'),
    elevated: require('../../assets/training/load-body/scapula-elevated.png'),
    high: require('../../assets/training/load-body/scapula-high.png'),
  },
  코어: {
    rect: [163, 222, 574, 187],
    normal: require('../../assets/training/load-body/core-normal.png'),
    elevated: require('../../assets/training/load-body/core-elevated.png'),
    high: require('../../assets/training/load-body/core-high.png'),
  },
  앞허벅지: {
    rect: [155, 383, 590, 235],
    normal: require('../../assets/training/load-body/quad-normal.png'),
    elevated: require('../../assets/training/load-body/quad-elevated.png'),
    high: require('../../assets/training/load-body/quad-high.png'),
  },
  '햄스트링·둔근': {
    rect: [169, 347, 570, 278],
    normal: require('../../assets/training/load-body/posterior-normal.png'),
    elevated: require('../../assets/training/load-body/posterior-elevated.png'),
    high: require('../../assets/training/load-body/posterior-high.png'),
  },
  내전근: {
    rect: [190, 398, 530, 232],
    normal: require('../../assets/training/load-body/adductor-normal.png'),
    elevated: require('../../assets/training/load-body/adductor-elevated.png'),
    high: require('../../assets/training/load-body/adductor-high.png'),
  },
  '고관절 외전근': {
    rect: [158, 339, 584, 87],
    normal: require('../../assets/training/load-body/abductor-normal.png'),
    elevated: require('../../assets/training/load-body/abductor-elevated.png'),
    high: require('../../assets/training/load-body/abductor-high.png'),
  },
  고관절: {
    rect: [171, 290, 523, 338],
    normal: require('../../assets/training/load-body/hip-normal.png'),
    elevated: require('../../assets/training/load-body/hip-elevated.png'),
    high: require('../../assets/training/load-body/hip-high.png'),
  },
  '종아리·발목': {
    rect: [165, 562, 570, 214],
    normal: require('../../assets/training/load-body/calf-normal.png'),
    elevated: require('../../assets/training/load-body/calf-elevated.png'),
    high: require('../../assets/training/load-body/calf-high.png'),
  },
};

// 앞·뒤 모형의 팔꿈치 아래에서 손목까지. 기존 근육 렌더의 굴곡은 비쳐 보이게 한다.
function Forearms({ color }: { color: string }) {
  return (
    <Svg viewBox="0 0 900 804" width="100%" height="100%" style={{ position: 'absolute' }}>
      <Defs>
        <LinearGradient id="armShade" x1="0%" x2="100%" y1="0%" y2="22%">
          <Stop offset="0" stopColor={color} stopOpacity={0.34} />
          <Stop offset="0.36" stopColor={color} stopOpacity={0.91} />
          <Stop offset="0.7" stopColor={color} stopOpacity={0.7} />
          <Stop offset="1" stopColor={color} stopOpacity={0.28} />
        </LinearGradient>
      </Defs>
      {['translate(0 0)', 'translate(451 0) scale(-1 1)'].map(transform => (
        <G key={transform} transform={transform}>
          <Path fill="url(#armShade)" d="M118 269 Q103 290 103 327 L101 361 98 393 120 395 Q123 375 136 345 Q149 307 143 287 L136 280 127 296Z" />
          <Path fill="none" stroke="#0b1d30" strokeWidth={2.4} strokeOpacity={0.24} d="M119 280 Q118 304 111 342 L105 382 M142 294 Q122 332 113 391" />
        </G>
      ))}
      {['translate(0 0)', 'translate(1348 0) scale(-1 1)'].map(transform => (
        <G key={transform + 'back'} transform={transform}>
          <Path fill="url(#armShade)" d="M567 269 Q548 294 551 358 L546 391 569 393 Q573 368 586 340 Q596 315 592 290 L581 296Z" />
          <Path fill="none" stroke="#0b1d30" strokeWidth={2.4} strokeOpacity={0.24} d="M568 288 Q564 325 552 383 M586 297 Q574 326 563 387" />
        </G>
      ))}
    </Svg>
  );
}

export const loadColors = { normal: '#7dd3fc', elevated: '#ffab53', high: '#ff817a', unknown: '#8194a9' };

export function LoadBody({ parts, focus }: { parts: TrainingLoadReport['parts']; focus?: string }) {
  const visible = focus ? parts.filter((p) => p.name === focus) : parts;
  // 폭 상한은 바깥 상자에 — 같은 상자에 aspectRatio 와 maxWidth 를 함께 주면 높이가 상한 전 폭으로 잡혀 그림이 세로로 늘어났다
  return (
    <View
      pointerEvents="none"
      style={{ width: '100%', maxWidth: 280, alignSelf: 'center', marginVertical: 6 }}
    >
      <View style={{ width: '100%', aspectRatio: 900 / 804 }}>
        <Image
          accessible={false}
          resizeMode="stretch"
          fadeDuration={0}
          source={require('../../assets/training/load-body/base.png')}
          style={{ width: '100%', height: '100%' }}
        />
        {visible.map(({ name, level }) => {
          if (name === '손목·전완' && level !== 'unknown') {
            return <Forearms key={name} color={loadColors[level]} />;
          }
          const layer = layers[name];
          if (!layer || level === 'unknown') return null;
          const [x, y, w, h] = layer.rect;
          return (
            <Image
              key={name + level}
              accessible={false}
              resizeMode="stretch"
              fadeDuration={0}
              source={layer[level]}
              style={{
                position: 'absolute',
                left: `${(100 * x) / 900}%`,
                top: `${(100 * y) / 804}%`,
                width: `${(100 * w) / 900}%`,
                height: `${(100 * h) / 804}%`,
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

/**
 * 기록 탭 › 통계 › 부위별 세트(2026-12-17) — 훈련 부하와 같은 앞 · 뒤 그림 · 같은 부위 대응. 색의 뜻은 다르다: 세트 수만큼 하늘색이 진해질 뿐
 * (주황 · 빨강 같은 부하 경고색은 쓰지 않는다). 진하기 눈금은 lib/records/body-part-sets.ts bodyPartShade. 0 이면 칠하지 않아 어둡게 남는다.
 */
export function SetBody({ parts, maxWidth = 220 }: { parts: readonly { name: string; opacity: number }[]; maxWidth?: number }) {
  return (
    <View pointerEvents="none" accessible={false} style={{ width: '100%', maxWidth, alignSelf: 'center' }}>
      <View style={{ width: '100%', aspectRatio: 900 / 804 }}>
        <Image
          accessible={false}
          resizeMode="stretch"
          fadeDuration={0}
          source={require('../../assets/training/load-body/base.png')}
          style={{ width: '100%', height: '100%' }}
        />
        {parts.map(({ name, opacity }) => {
          if (!(opacity > 0)) return null;
          if (name === '손목·전완') {
            return (
              <View key={name} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity }}>
                <Forearms color={loadColors.normal} />
              </View>
            );
          }
          const layer = layers[name];
          if (!layer) return null;
          const [x, y, w, h] = layer.rect;
          return (
            <Image
              key={name}
              accessible={false}
              resizeMode="stretch"
              fadeDuration={0}
              source={layer.normal}
              style={{
                position: 'absolute',
                left: `${(100 * x) / 900}%`,
                top: `${(100 * y) / 804}%`,
                width: `${(100 * w) / 900}%`,
                height: `${(100 * h) / 804}%`,
                opacity,
              }}
            />
          );
        })}
      </View>
    </View>
  );
}
