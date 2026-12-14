import { HOLD } from '@/lib/report/isometric';
import { coreProfiles } from '@/lib/report/core-roles';
import { dailyRole } from '@/lib/report/daily-roles';

// 검색/통증용 bodyParts 순서를 바꾸지 않는다. 앞은 주동 1, 뒤는 보조 0.5.
// 파워·보조의 수행도 기여하지만 자동 감량은 근력 본운동에서만 허용한다.
const groups = new Map<string, readonly string[]>();
function register(slots: string[], ...parts: string[]) {
  for (const slot of slots) groups.set(slot, parts);
}
register(
  [
    '스쿼트',
    '한발 스쿼트',
    '런지·스플릿',
    '스텝업',
    '스쿼트 가속',
    '스플릿 가속',
    '수직 점프',
    '착지·감속',
  ],
  '앞허벅지',
  '햄스트링·둔근'
);
register(['무릎 신전'], '앞허벅지');
register(
  ['힌지', '힌지 가속', '후면 신전', '역도성 동작', '힌지 던지기'],
  '햄스트링·둔근',
  '코어'
);
register(['힙 신전', '무릎 굴곡'], '햄스트링·둔근');
register(['수평 도약', '측면 도약', '측면 가속'], '햄스트링·둔근', '앞허벅지');
register(['반복 탄성 점프', '종아리', '발등 굽힘'], '종아리·발목');
register(['고관절 내전'], '내전근');
register(['고관절 외전'], '고관절 외전근');
register(['고관절 조절'], '고관절');
register(
  ['수평 밀기', '경사 밀기', '수평 밀기 가속', '전방 패스'],
  '가슴',
  '삼두',
  '어깨'
);
register(['수평 밀기 + 삼두'], '삼두', '가슴', '어깨');
register(['수직 밀기', '대각선 밀기', '대각선 펀치'], '어깨', '삼두');
register(
  ['수직 당기기', '수평 당기기', '대각선 당기기', '수평 당기기 가속'],
  '등',
  '이두',
  '견갑'
);
register(['어깨 신전'], '등');
register(['측면 어깨'], '어깨');
register(['이두'], '이두');
register(['삼두'], '삼두');
register(['회전 던지기', '회전 가속', '슬램', '오버헤드 던지기'], '코어', '어깨');

// 구간을 한 세트씩 기록하는 유산소. 한 운동의 하루 기본 라운드를 합쳐 최대 1단위로 본다.
// 저강도 지속 유산소·워밍업·가동성·암케어는 웨이트 세트로 환산하지 않는다.
const intervals = new Map<string, { rounds: number; groups: readonly string[] }>([
  ['b299e0ec-9042-4cb8-a44f-cb6cb7f57ef0', { rounds: 8, groups: ['햄스트링·둔근', '코어'] }], // 케틀벨 스윙
  ['be9f970b-eaec-4820-a8de-3bc1dc671f65', { rounds: 6, groups: ['코어', '고관절'] }], // 마운틴 클라이머
  ['d442d25a-345f-44e7-8bee-b001adb71eb3', { rounds: 6, groups: ['앞허벅지', '햄스트링·둔근', '코어'] }], // 스텝 버피
]);

export function intervalRounds(id: string): number | undefined {
  return intervals.get(id)?.rounds;
}

const exceptions = new Map<string, readonly string[]>([
  [HOLD.lateral, ['앞허벅지', '내전근', '햄스트링·둔근']],
  [HOLD.fly, ['가슴', '어깨']],
  [HOLD.push, ['가슴', '삼두', '어깨', '코어']],
  [HOLD.side, ['코어', '어깨']],
  [HOLD.suitcase, ['코어', '손목·전완']],
  ['986c5b6a-02ef-4c1b-bda2-cf2336930db3', ['앞허벅지', '종아리·발목']],
  ['0fcd2b23-8ce7-4e78-b0ec-7bc5063563cf', ['앞허벅지', '햄스트링·둔근']],
  ['4cf6f957-3408-46a5-95a5-0fa7fdcf2e3b', ['앞허벅지', '햄스트링·둔근', '종아리·발목']], // 바벨을 등에 지고 미는 랙 프레스
  ['5fba8b53-85c7-4312-b6c8-a20aa4aeda6c', ['코어', '고관절']], // 골반에 건 밴드 회전
  ['13ef4542-c713-493b-a5a8-1773d23720fa', ['가슴', '삼두', '코어']], // 메디신볼 푸시 슬램
  ['23a991b2-65fc-49d1-b9ca-a625ffe5b17a', ['앞허벅지', '햄스트링·둔근']],
  ['749dedba-9a69-4794-ade7-064396937d0e', ['햄스트링·둔근', '앞허벅지']],
  ['b8824072-2af5-4863-96ca-ffb703ad8359', ['종아리·발목']],
  ['3477de25-20c4-41ea-852b-cfd72a46732d', ['가슴', '삼두', '어깨']],
  ['89813fa8-d852-46c3-9f09-1481f19b6a78', ['햄스트링·둔근', '앞허벅지', '코어']], // 트랩바 데드리프트
  ['68940d99-7734-4947-866e-2b762a55d826', ['앞허벅지', '내전근', '햄스트링·둔근']],
  ['dd47cc19-c1a4-4202-bdee-b03d10b69b39', ['앞허벅지', '내전근', '햄스트링·둔근']],
  ['40e17e02-1dc7-43fc-9e60-382ce31236fd', ['앞허벅지', '내전근', '햄스트링·둔근']],
  ['2a1fee60-3a88-42b4-8dd1-c0a62d691d9f', ['앞허벅지', '내전근', '햄스트링·둔근']],
  ['dc4c785c-98cc-4b5c-96b4-e12f15c9d743', ['햄스트링·둔근', '앞허벅지', '내전근']],
  ['18b52c41-863b-48f9-91d5-3e4bec44aea6', ['햄스트링·둔근', '앞허벅지']],
]);

export function fatigueGroups(id: string): readonly string[] {
  const specific = exceptions.get(id) ?? intervals.get(id)?.groups;
  if (specific) return specific;
  if (coreProfiles.has(id)) return ['코어'];
  const role = dailyRole(id);
  return (role && groups.get(role.slot)) ?? [];
}
