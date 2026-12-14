/**
 * 싱커 운동영상 · 버티기 12종. 원본은 YouTube에서 바로 재생한다.
 * node --env-file=.env scripts/library-isometric-2026-12-14.mjs --check
 * 검토한 DB와 콘텐츠가 일치할 때만 --apply=<확인값>. 재조회는 --verify.
 * 기존 행은 수정하지 않는다. 일부만 등록됐거나 제목·링크가 겹치면 전체 중단한다.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

// 앱은 '이렇게 하세요'만 펼쳐 보여준다. 자세를 조절하고 멈추는 기준도 여기에 둔다.
const entries = [
  {
    id: '8a5c937f-521d-4d55-a763-871ff062602a', referenceVideoId: 'MpjO3dbsdqg',
    title: '한발 서서 옆으로 벽 밀기', category: '하체 스트렝스', bodyParts: ['고관절', '햄스트링·둔근'],
    movementPattern: '보강', equipment: ['맨몸'], difficulty: '초급', intensity: '낮음',
    holdSeconds: 10, perSide: true, restSeconds: 45,
    intro: '한 발로 서서 반대쪽 무릎으로 벽을 밉니다. 바닥을 딛는 쪽 엉덩이 옆에 힘을 주고 골반을 수평으로 유지하는 운동입니다.',
    method: [
      '벽을 옆에 두고 섭니다. 균형을 잡기 어려우면 손끝으로 벽을 짚습니다.',
      '벽 쪽 다리의 무릎을 굽혀 발을 듭니다. 무릎 바깥쪽을 벽에 댑니다.',
      '무릎으로 벽을 가볍게 밀면서 양쪽 골반 높이를 맞춥니다.',
      '편하게 숨을 쉬며 버팁니다. 몸통이 벽 쪽으로 기울면 발을 내립니다.',
      '방향을 바꿔 반대쪽도 합니다. 왼발로 서서 오른 무릎으로 벽을 밀면 왼쪽으로 기록합니다.',
    ],
    purpose: '투구를 시작하며 한쪽 무릎을 들 때 축발 하나로 몸을 지탱합니다. 이때 골반이 한쪽으로 기울지 않도록 축발 쪽 엉덩이로 버티는 연습입니다.',
  },
  {
    id: 'dd3be8b8-a49e-42a4-9bbc-d869fc100da7', referenceVideoId: 'SKKxhCgQ7hM',
    title: '누워서 뒤꿈치 누르기', category: '하체 스트렝스', bodyParts: ['햄스트링·둔근'],
    movementPattern: '보강', equipment: ['맨몸'], difficulty: '초급', intensity: '낮음',
    holdSeconds: 5, perSide: true, restSeconds: 45,
    intro: '골반을 바닥에 댄 채 한쪽 뒤꿈치로 바닥을 눌러 허벅지 뒤쪽에 힘을 주는 운동입니다.',
    method: [
      '등을 대고 누워 한쪽 무릎을 굽힙니다. 반대쪽 다리는 편하게 뻗습니다.',
      '굽힌 다리의 발끝을 들고 뒤꿈치로 바닥을 누릅니다.',
      '뒤꿈치를 엉덩이 쪽으로 당기듯 힘을 줍니다. 발은 제자리에 둡니다.',
      '숨을 쉬면서 골반을 바닥에 붙입니다. 엉덩이가 들리면 힘을 풉니다.',
      '다리를 바꿔 반대쪽 뒤꿈치로도 바닥을 누릅니다.',
    ],
    purpose: '앞발이 땅에 닿을 때 무릎 주변 근육이 함께 힘을 냅니다. 누운 자세에서 허벅지 뒤쪽에 힘이 들어가는 느낌을 양쪽으로 나눠 확인합니다.',
  },
  {
    id: '38217762-2f30-4106-bacc-18ab3ec40759', referenceVideoId: '67-7SzwaMok',
    title: '무릎 굽힌 카프 레이즈 홀드', category: '하체 스트렝스', bodyParts: ['종아리·발목'],
    movementPattern: '카프', equipment: ['맨몸'], difficulty: '초급', intensity: '낮음',
    holdSeconds: 15, perSide: false, restSeconds: 45,
    intro: '무릎을 살짝 굽히고 양쪽 뒤꿈치를 들어 종아리에 힘을 유지하는 운동입니다.',
    method: [
      '벽을 마주 보고 두 발을 골반 너비로 벌립니다. 양손으로 벽을 가볍게 짚습니다.',
      '두 무릎을 살짝 굽히고 양쪽 뒤꿈치를 같은 높이로 듭니다.',
      '무릎 각도를 그대로 두고 편하게 숨을 쉬며 버팁니다.',
      '발목이 바깥으로 꺾이거나 무릎이 펴지면 바로 멈춥니다. 뒤꿈치는 천천히 내립니다.',
    ],
    purpose: '투구 준비 자세에서 무릎을 굽힌 채 체중을 옮길 때 발목도 함께 버팁니다. 양발 앞쪽에 고르게 힘을 싣고 발목이 좌우로 흔들리지 않게 연습합니다.',
  },
  {
    id: '24c07360-a577-4038-9118-fffcc9976d24', referenceVideoId: 'VMbm90p-GzA',
    title: '밴드 스트레이트암 풀다운 홀드', category: '상체 스트렝스', bodyParts: ['등', '견갑'],
    movementPattern: '당기기', equipment: ['밴드'], difficulty: '초급', intensity: '낮음',
    holdSeconds: 10, perSide: false, restSeconds: 45,
    intro: '팔을 길게 뻗어 밴드를 아래로 당긴 뒤 두 손을 허벅지 앞에 두고 등 옆쪽에 힘을 유지하는 운동입니다.',
    method: [
      '머리보다 높은 곳에 밴드를 단단히 고정합니다. 가볍게 당겨 빠지지 않는지 확인합니다.',
      '고정점을 마주 보고 양손으로 밴드를 잡습니다. 팔꿈치를 살짝 굽힙니다.',
      '팔꿈치 각도를 그대로 두고 두 손을 허벅지 앞까지 내립니다.',
      '어깨가 귀 쪽으로 올라가지 않게 하고 숨을 쉬며 버팁니다.',
      '허리가 뒤로 젖혀지면 손을 천천히 올립니다. 다음에는 고정점에 조금 더 가까이 섭니다.',
    ],
    purpose: '던지는 팔을 내릴 때 어깨와 몸통이 함께 움직입니다. 이 운동에서는 허리를 젖히지 않고 어깨에서 팔을 내리는 동작에 집중합니다.',
  },
  {
    id: 'bd28e110-d312-4390-b10f-4da25dce22a5', referenceVideoId: 'j9hd6roHsgQ',
    title: '스플릿 스탠스 밴드 팔로프 홀드', category: '코어', bodyParts: ['코어'],
    movementPattern: null, equipment: ['밴드'], difficulty: '초급', intensity: '낮음',
    holdSeconds: 10, perSide: true, restSeconds: 45,
    intro: '두 발을 앞뒤로 벌리고 옆에서 당기는 밴드에 맞서 가슴과 골반을 정면으로 유지하는 운동입니다.',
    method: [
      '밴드를 가슴 높이에 고정합니다. 가볍게 당겨 빠지지 않는지 확인합니다.',
      '고정점을 옆에 두고 두 발을 앞뒤로 벌립니다. 밴드를 양손으로 잡아 가슴 앞에 둡니다.',
      '두 손을 정면으로 뻗습니다. 가슴과 골반이 같은 방향을 보도록 합니다.',
      '편하게 숨을 쉽니다. 손이 옆으로 끌려가면 가슴 앞으로 천천히 가져옵니다.',
      '몸을 반대로 돌려 앞발을 바꾼 뒤 다시 합니다. 밴드가 왼쪽에서 당기면 왼쪽으로 기록합니다.',
    ],
    purpose: '투구할 때는 앞발을 내딛고 몸통을 돌리는 시점이 중요합니다. 두 발을 앞뒤로 둔 채 옆에서 힘을 받아도 몸통이 따라 돌아가지 않게 연습합니다.',
  },
  {
    id: 'b3711023-d5cc-4f9f-a084-e8c8feecf03d', referenceVideoId: 'CDz-FVHjDpc',
    title: '푸시업 중간 버티기', category: '상체 스트렝스', bodyParts: ['가슴', '삼두', '코어'],
    movementPattern: '밀기', equipment: ['맨몸'], difficulty: '중급', intensity: '중간',
    holdSeconds: 8, perSide: false, restSeconds: 60,
    intro: '푸시업을 하다 중간 높이에서 멈춰 가슴과 팔 뒤쪽에 힘을 유지하는 운동입니다.',
    method: [
      '두 손을 어깨보다 조금 넓게 짚고 다리를 뒤로 뻗습니다.',
      '머리부터 발뒤꿈치까지 일직선으로 맞춥니다.',
      '팔꿈치를 비스듬히 뒤로 굽혀 몸을 절반 정도 내립니다.',
      '손바닥으로 바닥을 밀며 숨을 쉽니다. 팔꿈치 각도를 그대로 유지합니다.',
      '허리가 처지거나 엉덩이가 들리면 무릎을 바닥에 댑니다.',
    ],
    purpose: '상체로 힘을 낼 때 몸통까지 흔들리면 팔의 위치도 달라집니다. 손으로 바닥을 밀면서 가슴과 골반이 한 줄을 유지하도록 연습합니다.',
  },
  {
    id: 'dbb00ad5-1ebd-408f-8ed5-ff5ceb55acc7', referenceVideoId: '9-E7YW2WAlM',
    title: '스플릿 스쿼트 홀드', category: '하체 스트렝스', bodyParts: ['고관절', '햄스트링·둔근'],
    movementPattern: '런지', equipment: ['맨몸'], difficulty: '초급', intensity: '중간',
    holdSeconds: 10, perSide: true, restSeconds: 60,
    intro: '두 발을 앞뒤로 벌리고 무릎을 굽힌 채 앞다리로 체중을 지탱하는 운동입니다.',
    method: [
      '두 발을 골반 너비로 벌리고 한 발을 뒤로 뺍니다. 뒷발은 앞꿈치로 바닥을 짚습니다.',
      '앞발 전체를 바닥에 붙인 채 양쪽 무릎을 굽힙니다.',
      '뒷무릎이 바닥에 닿기 전에 멈춥니다. 앞무릎은 발끝과 같은 방향을 향합니다.',
      '자연스럽게 숨을 쉽니다. 앞발 뒤꿈치가 들리면 몸을 조금 높입니다.',
      '앞발로 바닥을 밀어 일어섭니다. 앞발을 기준으로 기록하고 다리를 바꿉니다.',
    ],
    purpose: '투구할 때 앞발이 땅에 닿으면 벌어진 두 다리 사이에서 몸을 지탱합니다. 앞발 전체로 바닥을 누른 채 앞무릎이 안쪽으로 흔들리지 않게 연습합니다.',
  },
  {
    id: '0bba0610-59d8-4472-b728-11616cc77ec4', referenceVideoId: 'RqTI7IPF27U',
    title: '레터럴 런지 홀드', category: '하체 스트렝스', bodyParts: ['고관절', '햄스트링·둔근'],
    movementPattern: '런지', equipment: ['맨몸'], difficulty: '중급', intensity: '중간',
    holdSeconds: 10, perSide: true, restSeconds: 60,
    intro: '두 발을 넓게 벌리고 한쪽 다리로 체중을 받아 허벅지와 엉덩이에 힘을 유지하는 운동입니다.',
    method: [
      '두 발을 어깨보다 넓게 벌리고 섭니다.',
      '엉덩이를 뒤로 보내며 한쪽 무릎을 굽힙니다. 반대쪽 다리는 길게 폅니다.',
      '양쪽 발바닥을 바닥에 붙입니다. 굽힌 무릎과 발끝의 방향을 맞춥니다.',
      '편하게 숨을 쉽니다. 발이 들리거나 무릎이 안으로 모이면 몸을 조금 높입니다.',
      '굽힌 다리로 바닥을 밀어 가운데로 돌아옵니다. 굽힌 다리를 기준으로 기록하고 반대쪽도 합니다.',
    ],
    purpose: '투구판 위에서 몸을 옆으로 옮길 때 다리마다 받는 무게가 달라집니다. 체중이 한쪽에 실린 상태에서 무릎과 발의 방향을 맞추는 연습입니다.',
  },
  {
    id: '414eefe6-627a-4b28-b9d0-3d87b9c533f5', referenceVideoId: 'N5n6BDQlYbA',
    title: '긴 레버 햄스트링 브리지 홀드', category: '하체 스트렝스', bodyParts: ['햄스트링·둔근', '고관절'],
    movementPattern: '힌지', equipment: ['맨몸'], difficulty: '중급', intensity: '중간',
    holdSeconds: 10, perSide: false, restSeconds: 60,
    intro: '뒤꿈치를 엉덩이에서 멀리 두고 골반을 들어 허벅지 뒤쪽과 엉덩이로 버티는 운동입니다.',
    method: [
      '등을 대고 누워 두 발을 골반 너비로 벌립니다.',
      '무릎이 살짝 굽혀질 때까지 뒤꿈치를 엉덩이에서 멀리 옮깁니다. 발끝을 듭니다.',
      '양쪽 뒤꿈치로 바닥을 누르며 골반을 들어 올립니다.',
      '허리를 젖히지 않고 편하게 숨을 쉽니다. 양쪽 골반 높이를 맞춥니다.',
      '골반이 한쪽으로 기울거나 허리가 꺾이면 엉덩이를 천천히 내립니다.',
    ],
    purpose: '마운드에서 몸을 앞으로 옮길 때 고관절을 펴는 힘을 씁니다. 허벅지 뒤쪽과 엉덩이로 골반을 들고 허리는 같은 자세를 유지하는 연습입니다.',
  },
  {
    id: 'b3e87cc4-d3f0-4da2-9d25-177255910338', referenceVideoId: 'evUAIWR7BRY',
    title: '밴드 체스트 플라이 홀드', category: '상체 스트렝스', bodyParts: ['가슴', '어깨'],
    movementPattern: '고립', equipment: ['밴드'], difficulty: '중급', intensity: '중간',
    holdSeconds: 10, perSide: false, restSeconds: 60,
    intro: '등 뒤에서 당기는 밴드를 잡고 두 팔을 가슴 앞에 모아 가슴 근육에 힘을 유지하는 운동입니다.',
    method: [
      '밴드를 가슴 높이에 고정합니다. 가볍게 당겨 빠지지 않는지 확인합니다.',
      '고정점을 등지고 양손으로 밴드의 양끝을 잡습니다. 두 발을 앞뒤로 벌립니다.',
      '팔꿈치를 살짝 굽힌 채 큰 공을 안듯 두 손을 가슴 앞에 모읍니다.',
      '팔꿈치 각도를 유지하며 숨을 쉽니다. 어깨가 들리면 힘을 풀고 고정점에 조금 더 가까이 섭니다.',
      '두 팔을 천천히 벌립니다. 팔꿈치가 몸통 뒤로 넘어가기 전에 멈춥니다.',
    ],
    purpose: '공을 던질 때 위팔을 몸 앞쪽으로 모으는 동작이 나옵니다. 팔꿈치 각도를 고정하면 가슴에 힘을 주어 양팔을 모으는 감각을 익힐 수 있습니다.',
  },
  {
    id: '92d6e589-7cbd-4b68-b236-ba485f65a5bf', referenceVideoId: 'Oe9Tp9SvTCE',
    title: '기본 사이드 플랭크', category: '코어', bodyParts: ['코어', '어깨'],
    movementPattern: null, equipment: ['맨몸'], difficulty: '초급', intensity: '중간',
    holdSeconds: 10, perSide: true, restSeconds: 45,
    intro: '옆으로 누워 한쪽 팔꿈치와 발로 몸을 지탱하며 옆구리에 힘을 유지하는 운동입니다.',
    method: [
      '옆으로 누워 아래쪽 팔꿈치를 어깨 바로 밑에 놓고 팔뚝을 바닥에 댑니다.',
      '두 다리를 펴고 발을 포갭니다. 아래쪽 팔뚝과 발 바깥쪽으로 바닥을 밉니다.',
      '발로 버티기 어려우면 두 무릎을 굽혀 아래쪽 무릎을 바닥에 댑니다.',
      '골반을 들어 어깨부터 발목까지 일직선으로 만듭니다. 무릎을 댔다면 어깨부터 무릎까지 맞춥니다.',
      '편하게 숨을 쉽니다. 골반이 처지거나 가슴이 바닥 쪽으로 돌아가면 몸을 내립니다.',
      '바닥을 짚은 팔을 기준으로 기록하고 반대쪽도 합니다.',
    ],
    purpose: '한 발로 서거나 앞발로 체중을 받을 때 옆구리 근육이 몸통을 지탱합니다. 몸이 어느 쪽에서 더 쉽게 기우는지 양쪽을 번갈아 확인합니다.',
  },
  {
    id: '149e66dc-cb1e-4406-a387-6610a20f0ae6', referenceVideoId: 'Xz3cB5caNwU',
    title: '덤벨 수트케이스 홀드', category: '코어', bodyParts: ['코어', '손목·전완'],
    movementPattern: null, equipment: ['덤벨'], difficulty: '초급', intensity: '중간',
    holdSeconds: 15, perSide: true, restSeconds: 60,
    intro: '덤벨 한 개를 한 손에 들고 제자리에 서서 몸통이 옆으로 기울지 않게 버티는 운동입니다.',
    method: [
      '두 발을 골반 너비로 벌리고 한 손에 덤벨을 듭니다.',
      '팔을 몸 옆으로 늘어뜨립니다. 덤벨을 허벅지에 기대지 않습니다.',
      '양발에 체중을 고르게 싣고 양쪽 어깨와 골반 높이를 맞춥니다.',
      '정면을 보며 숨을 쉽니다. 몸이 기울거나 손에 힘이 풀리면 무릎과 엉덩이를 굽혀 덤벨을 내려놓습니다.',
      '덤벨을 든 손을 기준으로 기록합니다. 손을 바꿔 같은 무게로 버팁니다.',
    ],
    purpose: '한쪽 팔로 공을 던질 때도 몸통의 기울기를 조절해야 합니다. 한 손에만 무게를 든 상태에서 양쪽 어깨와 골반 높이가 달라지는지 확인합니다.',
  },
];

export const exercises = entries.map(({ intro, method, purpose, ...fields }) => ({
  ...fields,
  description: [
    '■ 어떤 운동인가', intro, '', '■ 이렇게 하세요', ...method.map(s => '· ' + s),
    '', '■ 투수에게 왜 필요한가', purpose,
  ].join('\n'),
  source: 'REFERENCE', videoPath: null, thumbPath: null, hiddenAt: null,
  aspectRatio: 1.778, sets: 2, reps: null, targetMuscles: [],
}));

const cols = Object.keys(exercises[0]);
const ids = exercises.map(e => e.id);
const normalize = title => title.normalize('NFC').replace(/\s+/g, '').toLowerCase();
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

async function run(mode) {
  const apply = /^--apply=[a-f0-9]{64}$/.test(mode);
  assert(apply || ['--check', '--verify'].includes(mode), 'Expected --check, --verify or --apply=<hash>');
  assert(process.env.DATABASE_URL);
  assert.equal(exercises.length, 12);
  for (const k of ['title', 'referenceVideoId', 'id']) {
    assert.equal(new Set(exercises.map(e => k === 'title' ? normalize(e[k]) : e[k])).size, 12);
  }
  for (const e of exercises) assert.match(e.referenceVideoId, /^[\w-]{11}$/);
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000, statement_timeout: 15000,
  });
  const query = (sql, args) => client.query(sql, args).then(result => result.rows);
  const inventory = () => query('SELECT id, title, "referenceVideoId", md5(row_to_json(e)::text) AS fingerprint FROM "ExerciseVideo" e ORDER BY id');
  const other = rows => rows.filter(row => !ids.includes(row.id));
  try {
    await client.connect();
    await query(apply ? 'BEGIN ISOLATION LEVEL SERIALIZABLE' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    if (apply) {
      await query("SET LOCAL lock_timeout = '3s'");
      await query("SELECT pg_advisory_xact_lock(hashtext('sinker-library-isometric-20261214'))");
    }
    const before = await inventory();
    const old = other(before);
    const count = before.length - old.length;
    assert(count === 0 || count === 12, 'Partial batch exists');
    for (const e of exercises) {
      assert(!old.some(r => r.referenceVideoId === e.referenceVideoId || normalize(r.title) === normalize(e.title)),
        'Conflicting exercise or YouTube ID for ' + e.title);
    }
    const key = hash([old, exercises]);
    if (apply) assert.equal(mode, '--apply=' + key, 'Library or batch changed since check');
    if (apply && !count) {
      // 제약 조건과 기본값은 DB에 맡긴다. 한 일괄 요청 안에서 표시 순서만 1ms 간격으로 구분한다.
      const args = [];
      const values = exercises.map((e, i) => {
        const slots = cols.map(k => '$' + args.push(e[k]));
        return '(' + slots.join(', ') + ", now() at time zone 'UTC', (now() at time zone 'UTC') - interval '" + i + " milliseconds')";
      });
      const names = cols.map(k => '"' + k + '"').join(', ');
      const inserted = await query('INSERT INTO "ExerciseVideo" (' + names + ', "detailsFilledAt", "createdAt") VALUES ' + values.join(', ') + ' RETURNING id', args);
      assert.equal(inserted.length, 12);
    }
    const after = await inventory();
    assert.equal(hash(other(after)), hash(old), 'Existing exercises changed');
    const rows = await query('SELECT * FROM "ExerciseVideo" WHERE id = ANY($1::text[])', [ids]);
    if (count || apply || mode === '--verify') {
      assert.equal(rows.length, 12);
      for (const e of exercises) {
        const row = rows.find(r => r.id === e.id);
        assert(row?.detailsFilledAt && row.createdAt);
        for (const k of cols) assert.deepEqual(row[k], e[k], e.title + ' ' + k);
      }
    }
    await query('COMMIT');
    console.log(JSON.stringify({
      before: before.length, after: after.length, matched: rows.length, inserted: after.length - before.length,
      referenceTotal: after.filter(r => !!r.referenceVideoId).length,
      previousRowsHash: hash(old), ...(mode === '--check' ? { key } : {}),
    }));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(process.argv[2] ?? '--check').catch(error => {
    console.error(error.name, error.code, error.code === 'ERR_ASSERTION' ? error.message.slice(0, 110) : 'Library registration failed');
    process.exitCode = 1;
  });
}
