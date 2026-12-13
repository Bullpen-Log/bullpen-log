import { Image, View, type ImageSourcePropType } from 'react-native';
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

export function LoadBody({ parts, focus }: { parts: TrainingLoadReport['parts']; focus?: string }) {
  const visible = focus ? parts.filter((p) => p.name === focus) : parts;
  // 폭 상한은 바깥 상자에 — 같은 상자에 aspectRatio 와 maxWidth 를 함께 주면 높이가 상한 전 폭으로 잡혀 그림이 세로로 늘어났다
  return (
    <View pointerEvents="none" style={{ width: '100%', maxWidth: 280, alignSelf: 'center', marginVertical: 6 }}>
    <View style={{ width: '100%', aspectRatio: 900 / 804 }}>
      <Image
        accessible={false}
        resizeMode="stretch"
        fadeDuration={0}
        source={require('../../assets/training/load-body/base.png')}
        style={{ width: '100%', height: '100%' }}
      />
      {visible.map(({ name, level }) => {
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
