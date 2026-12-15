import { HOLD, WALL, HIGH_ANCHOR, CHEST_ANCHOR } from '@/lib/report/isometric';
import { coreProfiles } from '@/lib/report/core-roles';

/** 일일 추천 전용. 제목 번역과 독립적인 운동 ID 기준이며 중량 환산에는 사용하지 않는다. */
export type Arm = '이두' | '삼두';
type Movement = {
  family?: string;
  arm?: Arm;
  compoundArm?: boolean;
  technical?: boolean;
  gear?: readonly string[];
  step?: boolean;
  support?: '등에 지지' | '앞에서 받기' | '머리 위' | '상지 지지';
  direction?: '수평' | '수직' | '대각선';
};

// prettier-ignore
const profiles = new Map<string, Movement>([
  // 맨몸으로 분류돼 있어도 실제 수행에 지지대나 도구가 필요한 동작.
  ['e9e4d088-4b68-4456-9e54-34bff2f9e9f4', { gear: ['막대'] }], // 막대 피겨 8
  ['d0f6bafe-4e80-4fec-acf1-c028e6a03f8e', { gear: ['막대'] }], // 막대 오버헤드 스쿼트
  ['2d2948d6-99d6-4389-83c8-a36ddeb220da', { gear: ['막대'] }], // 막대 숄더 디스로케이트
  ['c0589b73-b251-430b-959c-0d9f46036e22', { gear: ['폼롤러'] }], // 폼롤러 흉추 신전
  ['cb464e11-b986-410f-b4f2-43411f71b142', { gear: ['폼롤러'] }], // 폼롤러 힙 에어플레인
  ['1245f132-13c1-44d5-8371-4609bdff7e16', { gear: [WALL] }], // 월 싯
  ['b4e7f412-c432-4e9e-80bc-7cc1c3c92993', { gear: [WALL] }], // 숄더 플렉션 월 스쿼트
  ['66c3a751-6d8e-4071-a06a-0c3321b5bbe4', { gear: [WALL] }], // 슬리퍼 스트레치
  ['8c6effeb-b0b6-4187-ab58-b020b7fbeb97', { gear: [WALL] }], // 짐볼 월 니 드라이브 아이소 홀드
  ['7b8a7735-954a-4268-94be-91d0f726f532', { gear: ['벽 또는 기둥'] }], // 스탠딩 힙 CAR
  ['97cb28a9-79b1-44a3-a80d-934d643663a0', { gear: ['벽 또는 기둥'] }], // 레그 스윙 앞뒤
  ['f79cdd74-e19c-40b4-9475-6a4c9dbcfad7', { gear: [HIGH_ANCHOR] }], // 밴드 어깨 디스트랙션
  ['953f9d01-3669-485d-a607-259365c82f46', { gear: [CHEST_ANCHOR] }], // 하프닐링 밴드 팔로프 프레스
  [HOLD.wall, { family: '고관절 외전', gear: [WALL] }],
  [HOLD.heel, { family: '햄스트링 컬' }],
  [HOLD.calf, { family: '카프 레이즈', gear: [WALL] }],
  [HOLD.lat, { family: '어깨 신전', direction: '수직', gear: [HIGH_ANCHOR] }],
  [HOLD.pallof, { gear: [CHEST_ANCHOR] }],
  [HOLD.push, { family: '푸시업', direction: '수평', support: '상지 지지' }],
  [HOLD.split, { family: '스플릿 스쿼트' }],
  [HOLD.lateral, { family: '레터럴 런지' }],
  [HOLD.bridge, { family: '힙 쓰러스트' }],
  [HOLD.fly, { family: '체스트 플라이', gear: [CHEST_ANCHOR] }],
  [HOLD.side, { support: '상지 지지' }],
  ['cc1f99c3-c33b-495c-a0b0-02e1c0387121', { family: '평벤치', gear: ['바벨'], direction: '수평' }], // 벤치 프레스
  ['ae14fc46-956e-4568-a70d-78df6d703466', { family: '풀업', direction: '수직' }], // 풀업
  ['f5a3fc4e-c310-4762-bcc3-07c014b7c5aa', { support: '상지 지지', direction: '수평' }], // 싱글암 덤벨 로우
  ['0f9f8df6-2efb-4f85-b2db-84b966a1be94', { family: '백·박스 스쿼트', gear: ['바벨', '안전핀'], support: '등에 지지' }], // 박스 스쿼트
  ['00e3aa2c-052a-4b01-be1e-e96aa446d58d', { family: '푸시업', support: '상지 지지' }], // 밴드 보조 플라이오 푸시업
  ['dc822a45-81a6-4ae0-9edf-fc23f9869a9d', { family: '스플릿 스쿼트 점프' }], // 밴드 보조 스플릿 스쿼트 점프
  ['6e4874d3-5e72-4d6e-a51b-9c14b1482aaa', { family: '스플릿 스쿼트', technical: true, gear: ['바벨', '안전핀'], support: '등에 지지' }], // 핀 스플릿 스쿼트
  ['24f9e531-3c04-41cf-976f-f9f496c85da3', { family: '벤트오버 로우', support: '상지 지지', direction: '수평' }], // 고릴라 로우
  ['d2136ece-6888-45d2-af06-d4bbf8a6bdea', { direction: '수평' }], // 체스트 서포티드 덤벨 로우
  ['ae8e5430-bd4d-4a7b-9846-257556ea33b1', { family: '풀다운', direction: '수직' }], // 싱글암 케이블 풀다운
  ['198c22e8-cc94-476e-9be3-9322288f58b3', { family: '인클라인 벤치', gear: ['바벨', '벤치'], direction: '대각선' }], // 인클라인 벤치 프레스
  ['99672396-0335-4fb8-beb1-d02d04b0ac00', { family: '평벤치', direction: '수평' }], // 덤벨 벤치 프레스
  ['bc079210-0481-4f9a-93f4-b1976c13da61', { gear: ['벤치'], family: '인클라인 벤치', direction: '대각선' }], // 인클라인 덤벨 프레스
  ['d4ce2ed4-2092-4f9c-b321-31741963beff', { family: '수직 프레스', support: '머리 위', direction: '수직' }], // 싱글암 덤벨 숄더 프레스
  ['7bdc77c5-6ea6-417e-b5df-8356e8f29eeb', { family: '벤트오버 로우', direction: '수평' }], // 펜들레이 로우
  ['f9a30be4-1c48-492f-9467-e9731c38ab0f', { family: '벤트오버 로우', direction: '수평' }], // 바벨 로우
  ['91d762a0-bfd1-4013-85d1-f605065c2aa2', { family: '컬', arm: '이두' }], // 덤벨 컬
  ['85c334b4-50b3-45ba-830c-93b3308c2dc5', { family: '삼두 고립', arm: '삼두' }], // 케이블 트라이셉스 푸시다운
  ['57ac315c-fa82-455e-b3ac-617c4cfb64da', { family: '삼두 고립', arm: '삼두' }], // 케이블 트라이셉스 오버헤드 익스텐션
  ['f1b81b21-b64a-4f53-8d2c-8d588361d347', { family: '푸시업', support: '상지 지지', direction: '수평' }], // 푸시업
  ['0c6e203b-e329-4d51-864f-71aca6f1c8cd', { direction: '수평' }], // 시티드 케이블 로우
  ['fa67d601-0cdd-4695-9792-4521d4d90d4d', { family: '수직 프레스', gear: ['바벨'], support: '머리 위', direction: '수직' }], // 밀리터리 프레스
  ['f55d1b91-9fde-44a9-a955-88acb699c3cc', { family: '수직 프레스', support: '머리 위', direction: '수직' }], // 덤벨 숄더 프레스
  ['51cef6b8-8712-4127-bfb5-0a2876f3a32c', { arm: '이두' }], // 에센트릭 덤벨 프리처 컬
  ['868d711f-84fb-42f3-8693-a1e02ac725e9', { family: '백·박스 스쿼트', gear: ['바벨'], support: '등에 지지' }], // 바벨 백 스쿼트
  ['53e8133a-0f66-44f9-b59f-c0751cfcd2ab', { family: '스플릿 스쿼트' }], // 불가리안 스플릿 스쿼트
  ['b5e3f111-4689-41fd-b7be-427fda40fdfd', { family: '리버스 런지' }], // 덤벨 리버스 런지
  ['dd47cc19-c1a4-4202-bdee-b03d10b69b39', { family: '레터럴 런지' }], // 덤벨 레터럴 런지
  ['2a1fee60-3a88-42b4-8dd1-c0a62d691d9f', { family: '레터럴 런지' }], // 레터럴 런지
  ['3749cf55-0c72-4f9c-9ce7-22b6ca650b8e', { gear: ['랜드마인 거치대'] }], // 랜드마인 로테이션
  ['6ce63658-62fe-4a42-a0af-d9e90ec3509f', { family: '양발 RDL' }], // 덤벨 RDL
  ['3d7e1569-7ff4-4869-8da4-cf61a1566ed4', { family: '스텝업', step: true }], // 덤벨 스텝업
  ['ec84ee5c-bdd8-4dbd-b1b6-2468770c400e', { family: '싱글렉 RDL' }], // 싱글렉 덤벨 RDL
  ['d4ac893f-c252-4da3-9512-917e7fc561ed', { direction: '대각선' }], // 스탠딩 로우 투 하이 케이블 로우
  ['02e2e9ef-1e21-476f-94f1-d6a14996a977', { family: '싱글암 케이블 로우', direction: '수평' }], // 싱글암 케이블 로우
  ['3e7f5a39-dcbe-41e3-93d1-f37196c3b5dc', { family: '밴드 로우', direction: '수평' }], // 하프닐링 밴드 로우
  ['4bb084d1-cf99-4f33-a70a-03c135f5baa0', { family: '밴드 로우', direction: '수평' }], // 싱글암 밴드 로우 아이소 홀드
  ['0bb42dfe-4c50-4aa6-92ec-7ec4cbb1a49a', { support: '상지 지지', direction: '수평' }], // TRX 로우
  ['2da0ac06-0f71-452a-91c4-77c4baf01011', { family: '벤트오버 로우', direction: '수평' }], // 벤트오버 원판 로우 아이소 홀드
  ['3196fcf3-d8c2-4748-a166-453208d49ce6', { direction: '수평' }], // 체스트 서포티드 로우 아이소 홀드
  ['c128a50e-a1fb-4687-875c-44c15093b3dd', { family: '풀업', direction: '수직' }], // 친업
  ['9912c3bb-db7c-411b-a3e5-38f850fa8e01', { family: '풀다운', direction: '수직' }], // 하프닐링 밴드 풀다운
  ['388247ad-3373-4834-8484-69605b67e029', { direction: '수직' }], // 튜빙 스트레이트암 풀다운
  ['753b3531-f21e-4342-985f-6cb9718fbf08', { family: '플랫 덤벨 프레스', direction: '수평' }], // 덤벨 플로어 프레스
  ['aee68678-bf0e-4977-8d2a-597eb4343a86', { family: '플랫 덤벨 프레스', direction: '수평' }], // 힙 브리지 싱글암 덤벨 프레스
  ['5d9cde46-90cc-4a46-9056-60a8390fbafc', { direction: '수평' }], // 싱글암 케이블 프레스
  ['00024d87-7425-4111-9357-aee4a5171d43', { family: '평벤치', direction: '수평' }], // 싱글암 덤벨 벤치 프레스
  ['a2f81d6b-fc34-40b8-a82b-47fb9884c757', { family: '푸시업', support: '상지 지지', direction: '수평' }], // 중량 푸시업
  ['927bb4c5-77ef-44b4-b81d-830e909249bc', { family: '푸시업', support: '상지 지지', direction: '수평' }], // 인클라인 푸시업
  ['c955b5a9-b8e9-48e7-a5c6-294b9e525dfd', { family: '푸시업', support: '상지 지지', direction: '수평' }], // 밴드 저항 푸시업
  ['9b82fc9b-c773-4b55-bb0f-8e0cb1b2d551', { family: '푸시업', support: '상지 지지', direction: '수평' }], // 핸드 릴리스 푸시업
  ['33d0383b-c476-4d57-a521-9a4fdcfd9e86', { family: '내전근 등척성', support: '상지 지지' }], // 하프닐링 내전근 플랭크
  ['5b19a6d2-a9e0-4e08-9a97-4044952fba8e', { family: '박스 점프' }], // 박스 점프
  ['63605f6f-16d8-447b-8f00-f0690ad82e19', { family: '뎁스 드롭' }], // 뎁스 드롭
  ['c7fca9a6-2995-4f17-9a0a-695c474bcba6', { family: '뎁스 드롭' }], // 싱글렉 뎁스 드롭
  ['db60b7c3-4879-4c26-a86c-46bd93402777', { family: '뎁스 점프', technical: true }], // 뎁스 점프 투 박스
  ['ff164c01-c5ed-4cbb-a8be-365438e3bcb5', { family: '스냅다운' }], // 더블렉 스냅다운
  ['0349605f-2c46-4c2d-afec-570069dd049a', { family: '스냅다운' }], // 싱글렉 스냅다운
  ['854ee1d0-f529-4ddf-b502-20afa9a9ce8b', { family: '스플릿 스쿼트 점프' }], // 불가리안 스플릿 스쿼트 점프
  ['258c0eee-85fe-46dd-b6a1-d2639bb58345', { family: '포고 홉' }], // 로우 포고 홉
  ['d4444630-9cac-4f30-95b7-eca80f4d5c61', { family: '포고 홉' }], // 싱글렉 로우 포고 홉
  ['47178d3f-15ad-40d6-b008-7aafaa4cbfbd', { gear: ['슬라이더'] }], // 슬라이더 바디 소
  ['5a2480cc-db5b-4b65-ad0c-d1d8f5317d9e', { family: '슬램', support: '머리 위' }], // 메디신볼 머리 위 내리치기 (오버헤드 슬램)
  ['c0e39a5a-b78d-48ed-b1ba-f2fd7b265009', { family: '평벤치' }], // 밴드 스피드 벤치 프레스
  ['7130118f-1f0d-46de-a44b-856425d28836', { family: '브로드 점프' }], // 제자리 멀리뛰기 (브로드 점프)
  ['a676ba56-9ad6-4bff-b97c-68d42f7c2e51', { family: '브로드 점프' }], // 발 넓게 벌려 제자리 멀리뛰기 (와이드 스탠스 브로드 점프)
  ['bac27e07-f194-4271-91ae-a66642dbe5dc', { family: '레터럴 밴드 워크' }], // 밴드 몬스터 워크
  ['f27ceaa6-67f4-4a58-af73-27b689616ecf', { family: '레터럴 밴드 워크' }], // 밴드 사이드 스텝
  ['ac65afbc-bbdf-4bcf-b960-61673d882284', { family: '레터럴 밴드 워크' }], // 밴드 스타 스텝
  ['4fd0f528-2fd8-43a6-b831-ef71681ca6c7', { family: '내전근 등척성', support: '상지 지지' }], // 쿼드러펫 벤치 내전근 아이소 홀드
  ['eae45602-6fe5-48d0-aef9-cb4f2509274f', { family: '내전근 등척성', support: '상지 지지' }], // 코펜하겐 플랭크
  ['7364a9ac-15a6-47b2-aa0c-52854bf82e2e', { support: '머리 위' }], // 싱글렉 고관절 회전 + 워터볼 프레스
  ['ce8abfa2-e0b0-4646-972b-cbc1853f6076', { family: '프론트 스쿼트', support: '앞에서 받기' }], // 덤벨 프론트랙 내로우 스쿼트
  ['4d9e09d9-5d9e-43a0-850d-cd916c1a4764', { arm: '이두' }], // 에센트릭 밴드 바이셉스 컬
  ['053f2f44-fc5f-49be-8467-a0cc97665884', { family: '프론트 스쿼트', support: '앞에서 받기' }], // 덤벨 프론트 스쿼트
  ['51c7bf3a-fac1-4f18-85c7-5fc1efbc8b92', { family: '프론트 스쿼트', gear: ['바벨'], support: '앞에서 받기' }], // 바벨 프론트 스쿼트
  ['3478a21a-89a0-4e3c-a0d6-efadf5ebe7f6', { gear: ['랜드마인 거치대'] }], // 랜드마인 스쿼트
  ['9cad367e-53c7-48e9-9612-5d2e0c078686', { family: '스플릿 스쿼트' }], // 불가리안 스플릿 스쿼트 아이소 홀드
  ['08a9c815-4017-4311-abc0-1cd0b0357ec1', { family: '싱글렉 박스 스쿼트' }], // 싱글렉 박스 스쿼트
  ['0676ee85-b2fc-4781-ae96-2bd8c89fb7b0', { family: '싱글렉 박스 스쿼트' }], // 원판 싱글렉 박스 스쿼트
  ['62e5e4ac-8699-4c05-95f3-088c703d25cb', { gear: ['보수볼'] }], // 보수볼 덤벨 포워드 런지
  ['68940d99-7734-4947-866e-2b762a55d826', { family: '레터럴 런지' }], // 고블렛 레터럴 런지
  ['40e17e02-1dc7-43fc-9e60-382ce31236fd', { family: '레터럴 런지', gear: ['랜드마인 거치대'] }], // 랜드마인 레터럴 런지
  ['4035bf7e-8687-4273-a816-7498fe41485b', { family: '리버스 런지' }], // 고블렛 리버스 런지
  ['da11d149-7aa9-48a3-8ff7-b80cd880322e', { family: '리버스 런지' }], // 싱글암 케틀벨 리버스 런지
  ['15658205-2c66-4dd2-a6fb-439869b0e592', { family: '스텝업', step: true }], // 덤벨 피처 스텝업
  ['cae432ec-396e-47ab-b8f4-d264f73beb61', { family: '양발 RDL' }], // 바벨 RDL
  ['2f46e036-af36-4344-8158-c7d92a394abb', { family: '양발 RDL', gear: ['랜드마인 거치대'] }], // 랜드마인 RDL
  ['7f21e445-ee79-4d11-996a-8e1fe936b0a7', { family: '양발 RDL' }], // 이센트릭 RDL
  ['130cd92f-3bdb-4b04-90dc-07eff60f538e', { family: '싱글렉 RDL' }], // 싱글렉 덤벨 데드스톱 RDL
  ['68f72e35-f8ca-4f99-ba5e-5ae06f4147cd', { family: '싱글렉 RDL', gear: ['랜드마인 거치대'] }], // 싱글렉 랜드마인 RDL
  ['618b535c-df6a-404b-9c63-5e93497d5464', { family: '싱글렉 RDL' }], // 싱글렉 메디신볼 RDL
  ['42295715-2c75-4145-bd59-7131666e808e', { family: '싱글렉 RDL' }], // 싱글렉 RDL 3방향 리치
  ['e4329d32-7532-4708-914b-6e2182fe8107', { family: '싱글렉 RDL', gear: ['보수볼'] }], // 보수볼 싱글렉 RDL
  ['a3dac15f-bcdf-4d9c-855b-978698783d17', { gear: ['발목 고정 지지대'], support: '상지 지지' }], // 노르딕 햄스트링 컬
  ['4fddc686-0c88-47fe-9070-71e9a1e9ef4b', { gear: [WALL], family: '싱글렉 카프' }], // 싱글렉 카프 레이즈
  ['cdae1cd2-448b-4b00-8bd6-e0ff2f64d46c', { gear: [WALL], family: '싱글렉 카프' }], // 덤벨 싱글렉 카프 레이즈
  ['6e002eec-9d51-4450-a61b-f2e6a2f7f4a4', { family: '풀업', direction: '수직' }], // 풀업 아이소 홀드
  ['042e00b3-2f64-449a-af63-e6cf75244653', { support: '상지 지지', direction: '수직' }], // 파이크 푸시업
  ['e45ca1c0-aafc-48f3-b450-933ad8da28c3', { family: '푸시업', support: '상지 지지', direction: '수평' }], // 덤벨 스퀴즈 푸시업
  ['f7f8adb9-3c49-45f8-8128-3395be40fdfc', { family: '평벤치', direction: '수평' }], // 덤벨 헥스 프레스
  ['222cc849-e3de-4562-8174-26b856384093', { family: '수직 프레스', support: '머리 위', direction: '수직' }], // 덤벨 푸시 프레스
  ['5fbf7e4f-28f4-472c-93e7-706377b1e5ca', { family: '컬', arm: '이두' }], // 덤벨 해머 컬
  ['efc8eb1e-eb4a-4a47-8691-48119353c296', { family: '컬', arm: '이두' }], // 조트만 컬
  ['43203508-6387-4ddc-ab44-68898ce293fc', { family: '컬', arm: '이두' }], // 크로스바디 해머 컬
  ['afc0ac93-9853-4017-8a22-b652a0fbea6b', { gear: ['벤치'], family: '컬', arm: '이두' }], // 인클라인 덤벨 컬
  ['45e00f5d-2857-4cb7-8079-7feb9f4a17ae', { family: '삼두 고립', arm: '삼두' }], // 시티드 덤벨 오버헤드 익스텐션
  ['9c3e9e11-ac5c-4fd5-803e-36c6aed65f83', { family: '삼두 고립', arm: '삼두' }], // 덤벨 라잉 트라이셉스 익스텐션
  ['fe1a4c31-541d-4355-84c4-b099000a48f0', { arm: '삼두' }], // 밴드 오버헤드 익스텐션
  ['f554831b-75fc-4507-afa7-8fd35c181f9f', { arm: '삼두' }], // 밴드 트라이셉스 푸시다운
  ['e9124066-f9a5-4154-831a-8cd229551cf7', { arm: '삼두' }], // 밴드 킥백 + 프로네이션
  ['c61dbb25-b509-4438-9072-ae52cb86642f', { family: '삼두 고립', arm: '삼두' }], // 덤벨 트라이셉스 킥백
  ['119ee9f0-b5da-4454-bc4f-2d4ebfbbb56e', { arm: '이두' }], // 밴드 하이 바이셉스 컬
  ['9f24f527-c615-44ea-8ac4-8fd1156184e7', { arm: '이두' }], // 덤벨 컬 드롭 캐치
  ['83af9c25-7f87-4928-8491-988a18c44935', { arm: '이두' }], // 엘보 플렉션 아이소메트릭 프레스
  ['89b14e01-8ca7-4b08-a79b-bc043d6ff140', { family: '오버헤드 스로우', support: '머리 위' }], // 무릎 꿇고 메디신볼 오버헤드 스로우
  ['e8aa9b21-643b-4bcb-b174-18c6e1116dc4', { family: '회전 토스' }], // 크로스언더 메디신볼 회전 토스
  ['6b204b36-d854-4b21-9619-da8a3dda0a52', { family: '푸시업', support: '상지 지지' }], // 인클라인 플라이오 푸시업
  ['d94f69e5-cf45-4abf-887c-b347b80c58a0', { family: '회전 토스' }], // 스트레치 스로우 (큰 공)
  ['4a63d7ac-ffe5-46bf-821c-e680b36b06ff', { family: '푸시업', support: '상지 지지' }], // 플라이오 푸시업
  ['ee3bbd77-109c-434d-8f97-71d966828d53', { family: '회전 토스' }], // 레터럴 셔플 스로우 (큰 공)
  ['8ad883fc-49b9-4b6a-ab63-244e96abe433', { family: '회전 토스' }], // 스플릿 스탠스 스로우 (큰 공)
  ['cb9009b1-df09-483a-86a7-1ae7be4bb23d', { family: '회전 토스' }], // 드롭스텝 메디신볼 회전 토스
  ['a2c755d9-8be0-4f24-b26c-293ebd7a46f3', { family: '박스 점프' }], // 싱글렉 박스 점프
  ['35a1430a-8f25-4415-9aea-2ee587c1a463', { family: '슬램' }], // 힌지 오버더톱 슬램 (큰 공)
  ['f7acfb47-01db-4d1b-a424-1e9204af3b42', { family: '슬램' }], // 스플릿 스탠스 메디신볼 슬램 (큰 공)
  ['fc480738-044d-48eb-bb61-51089cd8abc7', { family: '풀다운', direction: '수직' }], // 랫 풀다운
  ['ad50e37b-9ff8-4266-9b2a-af03b19c249b', { family: '랜드마인 밀기', gear: ['랜드마인 거치대'], direction: '대각선' }], // 하프닐링 랜드마인 프레스
  ['72dfaa22-44ab-4c8d-8ef7-4a8de03d3068', { family: '평벤치', gear: ['바벨', '안전핀'] }], // 바벨 스피드 벤치 프레스
  ['ffbcc8f4-70a7-4671-bc5b-b9032f3da6c6', { family: '랜드마인 밀기', gear: ['랜드마인 거치대'] }], // 랜드마인 회전 펀치
  ['1f1dfe14-6d52-4a78-8e9d-01fbf09a8e06', { family: '랜드마인 밀기', gear: ['랜드마인 거치대'] }], // 랜드마인 펀치
  ['636f4f96-8e1e-47c6-b5b6-bc004d59a204', { family: '푸시업', technical: true, support: '상지 지지' }], // 뎁스 드롭 플라이오 푸쉬업
  ['f60ca4bb-9189-4034-aee8-1d4ac954351f', { family: '푸시업', support: '상지 지지' }], // 박수 푸시업
  ['02f4256a-ce06-4728-8c5c-78651bd3156c', { support: '머리 위', direction: '수직' }], // 바텀업 케틀벨 프레스
  ['e628cd24-7cc1-4309-9f9f-dbd088d761ac', { gear: ['랜드마인 거치대'], direction: '수평' }], // 랜드마인 싱글암 로우
  ['92ec03d2-93e6-4d86-ae50-4ae590552a1b', { gear: ['바벨'], direction: '수평' }], // 인버티드 로우
  ['4548baf3-371f-4d77-8859-eceb1b229400', { family: '풀업', direction: '수직' }], // 뉴트럴 그립 풀업
  ['89813fa8-d852-46c3-9f09-1481f19b6a78', { family: '데드리프트', gear: ['트랩바'] }], // 트랩바 데드리프트
  ['324ae715-2f02-4b31-ba40-525fe1ea48b2', { family: '평벤치', arm: '삼두', compoundArm: true, gear: ['바벨'], direction: '수평' }], // 클로즈그립 벤치 프레스
  ['327dfeb1-613e-469d-912c-a1107f6ead06', { arm: '삼두' }], // 엘보 익스텐션 아이소메트릭 프레스
  ['24b60147-53d8-47d1-a619-94a2af25a4f9', { arm: '삼두' }], // 에센트릭 밴드 트라이셉스 푸시다운
  ['0968eec9-5c6d-4d90-8b63-01b3f6384f62', { family: '벤트오버 로우', direction: '수평' }], // 덤벨 벤트오버 로우
  ['392a9d7e-c945-40dd-b529-9d0246a6150d', { family: '리버스 런지', gear: ['바벨'], support: '등에 지지' }], // 바벨 런지
  ['4412ad9a-1de8-4850-9c42-cb6c6e8e9f47', { arm: '이두' }], // 플라이오볼 팔꿈치 드롭 캐치
  ['0cffc5e6-ade9-45ec-92ea-ad0bdb6f29ba', { family: '내전근 등척성', support: '상지 지지' }], // 숏 레버 코펜하겐
  ['6569a02f-cf88-4558-a3d0-8572d24b8be0', { gear: ['트랩바'] }], // 트랩바 점프
  ['83c69e0d-92ba-4158-9756-722863024a00', { family: '뎁스 점프', technical: true }], // 드롭 점프
  ['22bccb9e-09d8-4cc4-8453-10e984fcdd76', { family: '박스 점프' }], // 시티드 점프
  ['cae673e2-2ec1-4144-abff-38d282e95595', { family: '랜드마인 회전', gear: ['랜드마인 거치대'] }], // 스탠딩 랜드마인 로테이션
  ['04dc6f62-31c9-44a0-98d5-a33b45362e37', { family: '랜드마인 회전', gear: ['랜드마인 거치대'] }], // 스플릿 스탠스 랜드마인 로테이션
  ['64280713-d249-455b-b7c4-9664778de81b', { family: '오버헤드 스로우', support: '머리 위' }], // 오버헤드 메디신볼 스로우
  ['242d0be4-54b7-4aad-8350-a710e05d112a', { family: '회전 토스' }], // 와이드 스트레치 스로우 (큰 공)
  ['d62dbd19-45b0-48de-b011-6726b02514d2', { family: '회전 슬램' }], // 회전 앞다리 슬램 (큰 공)
  ['7c3741e7-6bb7-4125-92fa-baebcb2a8ad0', { family: '오버헤드 스로우', support: '머리 위' }], // 오버헤드 앞다리 스로우 + 모멘텀 (큰 공)
  ['79eaace2-be05-4fee-888c-6264366c44ae', { family: '회전 슬램' }], // 크로스오버 스텝 메디신볼 슬램
  ['9d6865f5-0cde-4300-8b7c-91d1eda7321f', { family: '회전 슬램' }], // 드롭스텝 메디신볼 슬램
  ['222ebb46-f2c0-4e58-bf8e-72e813e3746b', { technical: true, support: '머리 위' }], // 덤벨 스내치 (한 팔)
  ['9412d17a-5de9-4885-bbc8-06b21bc37d53', { technical: true, support: '앞에서 받기' }], // 행 클린
  ['c702021c-f319-4a32-85d5-86e666bd7be1', { family: '수직 프레스', technical: true, support: '앞에서 받기' }], // 바벨 푸시 프레스
  ['d8451540-fd85-42b2-9cf8-867f4a59b086', { technical: true, gear: ['바벨'], support: '등에 지지' }], // 바벨 시티드 박스 스쿼트 점프
  ['0fcd2b23-8ce7-4e78-b0ec-7bc5063563cf', { family: '오버커밍 스쿼트', technical: true, gear: ['바벨', '안전핀'] }], // 오버커밍 스플릿 스쿼트 (핀 풀)
  ['4cf6f957-3408-46a5-95a5-0fa7fdcf2e3b', { family: '오버커밍 스쿼트', technical: true, gear: ['바벨', '안전핀'], support: '등에 지지' }], // 오버커밍 스플릿 스탠스 랙 프레스
  ['23a991b2-65fc-49d1-b9ca-a625ffe5b17a', { family: '오버커밍 스쿼트', technical: true, gear: ['바벨', '안전핀'], support: '등에 지지' }], // 오버커밍 쿼터 스쿼트 (핀 푸시)
  ['749dedba-9a69-4794-ade7-064396937d0e', { technical: true, gear: ['바벨', '안전핀'] }], // 오버커밍 미드 사이 풀
  ['b8824072-2af5-4863-96ca-ffb703ad8359', { family: '싱글렉 카프', technical: true, gear: ['바벨', '안전핀'], support: '등에 지지' }], // 오버커밍 한 발 카프 레이즈
  ['3477de25-20c4-41ea-852b-cfd72a46732d', { family: '평벤치', technical: true, gear: ['바벨', '안전핀'] }], // 오버커밍 벤치 핀 프레스
  ['2aaa0b30-eac7-45ac-bb7c-bbd83ca30688', { support: '머리 위' }], // 웨이터 캐리 마치
  ['ae26e13a-be62-4fe1-8891-c26ce5179f6d', { direction: '수평' }], // 케틀벨 코크스크루 로우
  ['963e3eaf-ae8c-4c9d-86f0-020e0a65e39f', { family: '싱글암 케이블 로우', direction: '수평' }], // 니 서포티드 싱글암 케이블 로우
  ['709dce07-9632-4fc3-843c-268649f7cfb2', { family: '밴드 로우' }], // 스피드 밴드 로우
  ['e2e78dbd-36b0-4fcf-8df9-e70fc008c954', { family: '레터럴 런지' }], // 밴드 저항 폭발적 레터럴 런지
  ['50298d2b-fd1f-4265-8b67-e95c7815335e', { family: '데드리프트' }], // 밴드 저항 데드리프트
  ['a20a0ef4-fe4f-4e78-821a-130fce07f85e', { family: '데드리프트' }], // 데드리프트
  ['541919ae-c924-4374-bb7e-53c10d0ba3de', { family: '데드리프트' }], // 밴드 스모 데드리프트
  ['8e82b8ae-e53f-4409-a67c-2684fa58c010', { family: '싱글렉 RDL' }], // 싱글렉 RDL 케틀벨 핸드 패스
  ['b299e0ec-9042-4cb8-a44f-cb6cb7f57ef0', { family: '케틀벨 스윙' }], // 케틀벨 스윙 인터벌
  ['6cbff91c-05f7-4dbb-92cc-ee9aae8d8f62', { family: '케틀벨 스윙' }], // 케틀벨 스윙
  ['d800582b-00aa-475a-b2e1-c2e4616f40bd', { family: '레터럴 바운드' }], // 연속 레터럴 바운드
  ['71922c97-658b-4182-9b5c-b85d87b87008', { family: '레터럴 바운드' }], // 레터럴 점프 스틱 랜딩
  ['b7e3945e-142c-4672-86f1-fbdbcd956d74', { family: '힙 쓰러스트' }], // 힙 쓰러스트
  ['c53acfc3-9a2d-4340-84a1-d255cbc755f6', { family: '힙 쓰러스트' }], // 싱글렉 힙 쓰러스트
  ['d131581a-cbf3-4d42-8764-71e386949d69', { family: '힙 플렉서 스트레치' }], // 힙 플렉서 스트레치 + 회전
  ['9e2980ce-e668-4347-8680-db1a9360a451', { family: '힙 플렉서 스트레치' }], // 힙 플렉서 스트레치 (발 잡고)
  ['4acb4581-8817-42c0-a342-413243475421', { family: '힙 플렉서 스트레치' }], // 힙 플렉서 스트레치
  ['9d4ae24c-8ec4-4a83-8220-c967f27513a6', { family: '90/90 힙 스위치' }], // 90/90 힙 스위치 + 익스텐션
  ['6170b9ba-0caf-4735-8b2e-387f46e440ab', { family: '90/90 힙 스위치' }], // 90/90 힙 스위치
  ['91f9abad-a8b1-4ff1-bbc0-65f743fdfb1e', { gear: [HIGH_ANCHOR], family: '광배 밴드 스트레치' }], // 밴드 광배 스트레치
  ['dbe49bc7-f5d1-4f9b-90d9-ac04056d717e', { gear: [HIGH_ANCHOR], family: '광배 밴드 스트레치' }], // 한 팔 밴드 광배 스트레치
  ['58ccc770-0d40-4248-879c-c197d44e5efd', { family: '스트래들 스트레치' }], // 스트래들 스트레치 + 사이드 벤드
  ['22c6dafd-0179-4a6a-9b9e-093d154ead56', { family: '스트래들 스트레치' }], // 스트래들 스트레치 + 흉추 회전
  ['dffb94cf-d900-462b-8595-9ae621a0168b', { family: '스트래들 스트레치' }], // 스트래들 스트레치
  ['031c6625-2acb-49af-997e-01db69f2ad2c', { family: '내전근 록백' }], // 내전근 록백
  ['ff8a5d79-d6e5-4e07-9957-b9128a269d1f', { family: '내전근 록백' }], // 내전근 록백 + 스레드 더 니들
  ['84f3164f-253f-44a3-b4bd-52965be23c32', { family: '프로그 포즈' }], // 프로그 포즈
  ['7d52a9c6-62e4-4f29-a41f-0f1df9545d02', { family: '프로그 포즈' }], // 싱글렉 프로그 포즈
  ['da3a1867-9ca2-42b9-8bfe-e48f132ff6ce', { family: '고관절 내회전' }], // 수파인 고관절 내회전
  ['3c825adc-90f7-4626-b9fc-620a101ca4ab', { gear: ['폼롤러'], family: '고관절 내회전' }], // 시티드 폼롤러 고관절 내회전
  ['9a8cd142-04aa-4a76-a665-b386a343549f', { family: '벤트오버 리치' }], // 와이드 스탠스 벤트오버 리치
  ['dee05e37-40ab-4a70-9434-aae148ffeec2', { gear: [HIGH_ANCHOR], family: '벤트오버 리치' }], // 밴드 벤트오버 리치
  ['ab93bc55-6483-4f74-9b02-770c9044b7a7', { family: '고정식 자전거' }], // 실내 자전거
  ['99eb5e40-fe91-41da-ad28-b6ad3275bae1', { family: '고정식 자전거' }], // 리컴번트 자전거
  ['b5251f24-fc2a-42d9-b8fa-46e01ed1c222', { family: '스플릿 스쿼트' }], // 스피드 불가리안 스플릿 스쿼트
  ['206d5fa4-eb24-423f-aac9-7e928b93b4aa', { family: '스플릿 스쿼트' }], // 덤벨 스플릿 스쿼트
  ['8c7fc696-3bcd-4c41-8f8e-1f882a73cc33', { family: '백·박스 스쿼트' }], // 고블렛 박스 스쿼트
  ['2a9cc104-087c-4356-b146-1595a8dc7d43', { family: '브로드 점프' }], // 싱글렉 브로드 점프
  ['a26a8a36-f3ba-46b4-90d6-219d05be81bd', { family: '스텝업' }], // 덤벨 래터럴 스텝업
]);
const empty: Movement = {};
export function movement(id?: string): Readonly<Movement> {
  return (id && profiles.get(id)) || empty;
}

// 파워·근력과 보조·회복 구간에도 같은 변형 기준을 적용한다.
// 플로어 프레스는 장비 선택에서 평벤치와 구분하되 같은 날에는 한 종류만 둔다.
function variantFamily(id: string) {
  const family = profiles.get(id)?.family ?? coreProfiles.get(id)?.family;
  if (family === '싱글렉 카프') return '카프 레이즈';
  if (family === '플랫 덤벨 프레스') return '평벤치';
  // 코어 역할은 달라도 같은 날 한 손·양손 캐리를 연달아 배정하지 않는다.
  if (family === '한 손 운반' || family === '양손 운반') return '운반';
  return family;
}

export function variantTaken(id: string, taken: ReadonlySet<string>): boolean {
  const family = variantFamily(id);
  if (!family) return false;
  for (const other of taken) if (variantFamily(other) === family) return true;
  return false;
}
