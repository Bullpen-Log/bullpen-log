import { HOLD, isHold } from '@/lib/report/isometric';
import { coreProfiles } from '@/lib/report/core-roles';
import { movement, variantTaken } from '@/lib/report/daily-movements';

/** 일일 추천용 분류. 원본 라이브러리·수동 기록은 바꾸지 않는다. 코어는 core-roles.ts에서 분류한다. */
type FunctionOfLift =
  | '근력 본운동'
  | '파워'
  | '고립 보조'
  | '안정성 보조'
  | '복합 보조'
  | '등척성 보조'
  | '하체 보조'
  | '당기기 보조'
  | '팔 보조';
type DailyRole = { slot: string; role: FunctionOfLift };

// prettier-ignore
const roles = new Map<string, DailyRole>([
  [HOLD.wall, {slot: '고관절 외전', role: '등척성 보조'}],
  [HOLD.heel, {slot: '무릎 굴곡', role: '등척성 보조'}],
  [HOLD.calf, {slot: '종아리', role: '등척성 보조'}],
  [HOLD.lat, {slot: '어깨 신전', role: '등척성 보조'}],
  [HOLD.push, {slot: '수평 밀기', role: '등척성 보조'}],
  [HOLD.split, {slot: '런지·스플릿', role: '등척성 보조'}],
  [HOLD.lateral, {slot: '런지·스플릿', role: '등척성 보조'}],
  [HOLD.bridge, {slot: '힙 신전', role: '등척성 보조'}],
  [HOLD.fly, {slot: '가슴 모으기', role: '등척성 보조'}],
  ['bc079210-0481-4f9a-93f4-b1976c13da61', {slot: '경사 밀기', role: '근력 본운동'}], // 인클라인 덤벨 프레스
  ['198c22e8-cc94-476e-9be3-9322288f58b3', {slot: '경사 밀기', role: '근력 본운동'}], // 인클라인 벤치 프레스
  ['d4ac893f-c252-4da3-9512-917e7fc561ed', {slot: '대각선 당기기', role: '근력 본운동'}], // 스탠딩 로우 투 하이 케이블 로우
  ['ad50e37b-9ff8-4266-9b2a-af03b19c249b', {slot: '대각선 밀기', role: '근력 본운동'}], // 하프닐링 랜드마인 프레스
  ['9c3e9e11-ac5c-4fd5-803e-36c6aed65f83', {slot: '삼두', role: '팔 보조'}], // 덤벨 라잉 트라이셉스 익스텐션
  ['c61dbb25-b509-4438-9072-ae52cb86642f', {slot: '삼두', role: '팔 보조'}], // 덤벨 트라이셉스 킥백
  ['45e00f5d-2857-4cb7-8079-7feb9f4a17ae', {slot: '삼두', role: '팔 보조'}], // 시티드 덤벨 오버헤드 익스텐션
  ['57ac315c-fa82-455e-b3ac-617c4cfb64da', {slot: '삼두', role: '팔 보조'}], // 케이블 트라이셉스 오버헤드 익스텐션
  ['85c334b4-50b3-45ba-830c-93b3308c2dc5', {slot: '삼두', role: '팔 보조'}], // 케이블 트라이셉스 푸시다운
  ['4548baf3-371f-4d77-8859-eceb1b229400', {slot: '수직 당기기', role: '근력 본운동'}], // 뉴트럴 그립 풀업
  ['fc480738-044d-48eb-bb61-51089cd8abc7', {slot: '수직 당기기', role: '근력 본운동'}], // 랫 풀다운
  ['ae8e5430-bd4d-4a7b-9846-257556ea33b1', {slot: '수직 당기기', role: '근력 본운동'}], // 싱글암 케이블 풀다운
  ['c128a50e-a1fb-4687-875c-44c15093b3dd', {slot: '수직 당기기', role: '근력 본운동'}], // 친업
  ['ae14fc46-956e-4568-a70d-78df6d703466', {slot: '수직 당기기', role: '근력 본운동'}], // 풀업
  ['6e002eec-9d51-4450-a61b-f2e6a2f7f4a4', {slot: '수직 당기기', role: '등척성 보조'}], // 풀업 아이소 홀드
  ['9912c3bb-db7c-411b-a3e5-38f850fa8e01', {slot: '수직 당기기', role: '근력 본운동'}], // 하프닐링 밴드 풀다운
  ['f55d1b91-9fde-44a9-a955-88acb699c3cc', {slot: '수직 밀기', role: '근력 본운동'}], // 덤벨 숄더 프레스
  ['222cc849-e3de-4562-8174-26b856384093', {slot: '수직 밀기', role: '파워'}], // 덤벨 푸시 프레스
  ['fa67d601-0cdd-4695-9792-4521d4d90d4d', {slot: '수직 밀기', role: '근력 본운동'}], // 밀리터리 프레스
  ['02f4256a-ce06-4728-8c5c-78651bd3156c', {slot: '수직 밀기', role: '안정성 보조'}], // 바텀업 케틀벨 프레스
  ['d4ce2ed4-2092-4f9c-b321-31741963beff', {slot: '수직 밀기', role: '근력 본운동'}], // 싱글암 덤벨 숄더 프레스
  ['042e00b3-2f64-449a-af63-e6cf75244653', {slot: '수직 밀기', role: '근력 본운동'}], // 파이크 푸시업
  ['0bb42dfe-4c50-4aa6-92ec-7ec4cbb1a49a', {slot: '수평 당기기', role: '근력 본운동'}], // TRX 로우
  ['24f9e531-3c04-41cf-976f-f9f496c85da3', {slot: '수평 당기기', role: '근력 본운동'}], // 고릴라 로우
  ['963e3eaf-ae8c-4c9d-86f0-020e0a65e39f', {slot: '수평 당기기', role: '근력 본운동'}], // 니 서포티드 싱글암 케이블 로우
  ['0968eec9-5c6d-4d90-8b63-01b3f6384f62', {slot: '수평 당기기', role: '근력 본운동'}], // 덤벨 벤트오버 로우
  ['e628cd24-7cc1-4309-9f9f-dbd088d761ac', {slot: '수평 당기기', role: '근력 본운동'}], // 랜드마인 싱글암 로우
  ['f9a30be4-1c48-492f-9467-e9731c38ab0f', {slot: '수평 당기기', role: '근력 본운동'}], // 바벨 로우
  ['2da0ac06-0f71-452a-91c4-77c4baf01011', {slot: '수평 당기기', role: '등척성 보조'}], // 벤트오버 원판 로우 아이소 홀드
  ['0c6e203b-e329-4d51-864f-71aca6f1c8cd', {slot: '수평 당기기', role: '근력 본운동'}], // 시티드 케이블 로우
  ['f5a3fc4e-c310-4762-bcc3-07c014b7c5aa', {slot: '수평 당기기', role: '근력 본운동'}], // 싱글암 덤벨 로우
  ['4bb084d1-cf99-4f33-a70a-03c135f5baa0', {slot: '수평 당기기', role: '등척성 보조'}], // 싱글암 밴드 로우 아이소 홀드
  ['02e2e9ef-1e21-476f-94f1-d6a14996a977', {slot: '수평 당기기', role: '근력 본운동'}], // 싱글암 케이블 로우
  ['92ec03d2-93e6-4d86-ae50-4ae590552a1b', {slot: '수평 당기기', role: '근력 본운동'}], // 인버티드 로우
  ['d2136ece-6888-45d2-af06-d4bbf8a6bdea', {slot: '수평 당기기', role: '근력 본운동'}], // 체스트 서포티드 덤벨 로우
  ['3196fcf3-d8c2-4748-a166-453208d49ce6', {slot: '수평 당기기', role: '등척성 보조'}], // 체스트 서포티드 로우 아이소 홀드
  ['ae26e13a-be62-4fe1-8891-c26ce5179f6d', {slot: '수평 당기기', role: '근력 본운동'}], // 케틀벨 코크스크루 로우
  ['3e7f5a39-dcbe-41e3-93d1-f37196c3b5dc', {slot: '수평 당기기', role: '근력 본운동'}], // 하프닐링 밴드 로우
  ['99672396-0335-4fb8-beb1-d02d04b0ac00', {slot: '수평 밀기', role: '근력 본운동'}], // 덤벨 벤치 프레스
  ['e45ca1c0-aafc-48f3-b450-933ad8da28c3', {slot: '수평 밀기', role: '근력 본운동'}], // 덤벨 스퀴즈 푸시업
  ['753b3531-f21e-4342-985f-6cb9718fbf08', {slot: '수평 밀기', role: '근력 본운동'}], // 덤벨 플로어 프레스
  ['f7f8adb9-3c49-45f8-8128-3395be40fdfc', {slot: '수평 밀기', role: '근력 본운동'}], // 덤벨 헥스 프레스
  ['c955b5a9-b8e9-48e7-a5c6-294b9e525dfd', {slot: '수평 밀기', role: '근력 본운동'}], // 밴드 저항 푸시업
  ['cc1f99c3-c33b-495c-a0b0-02e1c0387121', {slot: '수평 밀기', role: '근력 본운동'}], // 벤치 프레스
  ['00024d87-7425-4111-9357-aee4a5171d43', {slot: '수평 밀기', role: '근력 본운동'}], // 싱글암 덤벨 벤치 프레스
  ['5d9cde46-90cc-4a46-9056-60a8390fbafc', {slot: '수평 밀기', role: '근력 본운동'}], // 싱글암 케이블 프레스
  ['927bb4c5-77ef-44b4-b81d-830e909249bc', {slot: '수평 밀기', role: '근력 본운동'}], // 인클라인 푸시업
  ['a2f81d6b-fc34-40b8-a82b-47fb9884c757', {slot: '수평 밀기', role: '근력 본운동'}], // 중량 푸시업
  ['f1b81b21-b64a-4f53-8d2c-8d588361d347', {slot: '수평 밀기', role: '근력 본운동'}], // 푸시업
  ['9b82fc9b-c773-4b55-bb0f-8e0cb1b2d551', {slot: '수평 밀기', role: '근력 본운동'}], // 핸드 릴리스 푸시업
  ['aee68678-bf0e-4977-8d2a-597eb4343a86', {slot: '수평 밀기', role: '근력 본운동'}], // 힙 브리지 싱글암 덤벨 프레스
  ['324ae715-2f02-4b31-ba40-525fe1ea48b2', {slot: '수평 밀기 + 삼두', role: '복합 보조'}], // 클로즈그립 벤치 프레스
  ['d0188f51-6795-4154-9cb1-5b3e7dd766f6', {slot: '어깨 신전', role: '당기기 보조'}], // 덤벨 풀오버
  ['388247ad-3373-4834-8484-69605b67e029', {slot: '어깨 신전', role: '당기기 보조'}], // 튜빙 스트레이트암 풀다운
  ['91d762a0-bfd1-4013-85d1-f605065c2aa2', {slot: '이두', role: '팔 보조'}], // 덤벨 컬
  ['5fbf7e4f-28f4-472c-93e7-706377b1e5ca', {slot: '이두', role: '팔 보조'}], // 덤벨 해머 컬
  ['afc0ac93-9853-4017-8a22-b652a0fbea6b', {slot: '이두', role: '팔 보조'}], // 인클라인 덤벨 컬
  ['efc8eb1e-eb4a-4a47-8691-48119353c296', {slot: '이두', role: '팔 보조'}], // 조트만 컬
  ['43203508-6387-4ddc-ab44-68898ce293fc', {slot: '이두', role: '팔 보조'}], // 크로스바디 해머 컬
  ['37b9b6a9-5ef7-48d0-ab08-199c80c2b7b1', {slot: '측면 어깨', role: '고립 보조'}], // 사이드 레터럴 레이즈
  ['0cffc5e6-ade9-45ec-92ea-ad0bdb6f29ba', {slot: '고관절 내전', role: '하체 보조'}], // 숏 레버 코펜하겐
  ['eae45602-6fe5-48d0-aef9-cb4f2509274f', {slot: '고관절 내전', role: '하체 보조'}], // 코펜하겐 플랭크
  ['4fd0f528-2fd8-43a6-b831-ef71681ca6c7', {slot: '고관절 내전', role: '하체 보조'}], // 쿼드러펫 벤치 내전근 아이소 홀드
  ['33d0383b-c476-4d57-a521-9a4fdcfd9e86', {slot: '고관절 내전', role: '하체 보조'}], // 하프닐링 내전근 플랭크
  ['2c9c317f-e7da-4573-afc9-0464ea420b05', {slot: '고관절 내전', role: '하체 보조'}], // 힙 어덕션
  ['bac27e07-f194-4271-91ae-a66642dbe5dc', {slot: '고관절 외전', role: '하체 보조'}], // 밴드 몬스터 워크
  ['f27ceaa6-67f4-4a58-af73-27b689616ecf', {slot: '고관절 외전', role: '하체 보조'}], // 밴드 사이드 스텝
  ['ac65afbc-bbdf-4bcf-b960-61673d882284', {slot: '고관절 외전', role: '하체 보조'}], // 밴드 스타 스텝
  ['e2cee90d-d055-4063-babb-b8214194c0cf', {slot: '고관절 외전', role: '하체 보조'}], // 밴드 스탠딩 파이어 하이드런트
  ['ce346310-60ee-4d0d-bb83-3a9229912df2', {slot: '고관절 외전', role: '하체 보조'}], // 밴드 클램쉘
  ['09445a2f-7263-4738-8ef7-85f3cf82cf7c', {slot: '고관절 외전', role: '하체 보조'}], // 힙 어브덕션
  ['790c0e94-e2b3-4e90-a2b7-be47edb694aa', {slot: '고관절 조절', role: '하체 보조'}], // 수파인 밴드 고관절 굴곡·신전
  ['7364a9ac-15a6-47b2-aa0c-52854bf82e2e', {slot: '고관절 조절', role: '하체 보조'}], // 싱글렉 고관절 회전 + 워터볼 프레스
  ['2febc393-1542-4f7c-9cc1-8929de40406d', {slot: '고관절 조절', role: '하체 보조'}], // 싱글렉 밴드 고관절 내·외전 (반응성)
  ['8c6effeb-b0b6-4187-ab58-b020b7fbeb97', {slot: '고관절 조절', role: '하체 보조'}], // 짐볼 월 니 드라이브 아이소 홀드
  ['68940d99-7734-4947-866e-2b762a55d826', {slot: '런지·스플릿', role: '근력 본운동'}], // 고블렛 레터럴 런지
  ['4035bf7e-8687-4273-a816-7498fe41485b', {slot: '런지·스플릿', role: '근력 본운동'}], // 고블렛 리버스 런지
  ['18b52c41-863b-48f9-91d5-3e4bec44aea6', {slot: '런지·스플릿', role: '근력 본운동'}], // 고블렛 커시 스쿼트
  ['dd47cc19-c1a4-4202-bdee-b03d10b69b39', {slot: '런지·스플릿', role: '근력 본운동'}], // 덤벨 레터럴 런지
  ['b5e3f111-4689-41fd-b7be-427fda40fdfd', {slot: '런지·스플릿', role: '근력 본운동'}], // 덤벨 리버스 런지
  ['206d5fa4-eb24-423f-aac9-7e928b93b4aa', {slot: '런지·스플릿', role: '근력 본운동'}], // 덤벨 스플릿 스쿼트
  ['e905e93a-9e7c-46fc-bc14-e67f38f78d35', {slot: '런지·스플릿', role: '근력 본운동'}], // 덤벨 워킹 런지
  ['40e17e02-1dc7-43fc-9e60-382ce31236fd', {slot: '런지·스플릿', role: '근력 본운동'}], // 랜드마인 레터럴 런지
  ['2a1fee60-3a88-42b4-8dd1-c0a62d691d9f', {slot: '런지·스플릿', role: '근력 본운동'}], // 레터럴 런지
  ['392a9d7e-c945-40dd-b529-9d0246a6150d', {slot: '런지·스플릿', role: '근력 본운동'}], // 바벨 런지
  ['62e5e4ac-8699-4c05-95f3-088c703d25cb', {slot: '런지·스플릿', role: '안정성 보조'}], // 보수볼 덤벨 포워드 런지
  ['53e8133a-0f66-44f9-b59f-c0751cfcd2ab', {slot: '런지·스플릿', role: '근력 본운동'}], // 불가리안 스플릿 스쿼트
  ['9cad367e-53c7-48e9-9612-5d2e0c078686', {slot: '런지·스플릿', role: '등척성 보조'}], // 불가리안 스플릿 스쿼트 아이소 홀드
  ['da11d149-7aa9-48a3-8ff7-b80cd880322e', {slot: '런지·스플릿', role: '근력 본운동'}], // 싱글암 케틀벨 리버스 런지
  ['e42b29c8-b783-48fb-a789-837a6565f2b5', {slot: '런지·스플릿', role: '근력 본운동'}], // 코사크 스쿼트
  ['dc4c785c-98cc-4b5c-96b4-e12f15c9d743', {slot: '런지·스플릿', role: '근력 본운동'}], // 트랜스버스 런지
  ['a3dac15f-bcdf-4d9c-855b-978698783d17', {slot: '무릎 굴곡', role: '하체 보조'}], // 노르딕 햄스트링 컬
  ['3d471200-8e15-4e65-8647-4cb0c3b021e5', {slot: '무릎 굴곡', role: '하체 보조'}], // 레그 컬
  ['1a80560e-d281-4b18-993e-ecaa175135c5', {slot: '무릎 굴곡', role: '하체 보조'}], // 짐볼 햄스트링 컬
  ['a74e638f-b231-4062-898b-191dc8fda4b7', {slot: '무릎 신전', role: '하체 보조'}], // 레그 익스텐션
  ['d231717f-0891-4c51-9d51-ce866d3b0334', {slot: '무릎 신전', role: '하체 보조'}], // 리버스 노르딕 컬
  ['8e77ca8d-ba7c-4196-a249-977d59194d39', {slot: '무릎 신전', role: '하체 보조'}], // 밴드 터미널 니 익스텐션
  ['d65ecc15-2f41-4e82-9a1a-a0478bff6d77', {slot: '발등 굽힘', role: '하체 보조'}], // 티비알리스 레이즈
  ['8c7fc696-3bcd-4c41-8f8e-1f882a73cc33', {slot: '스쿼트', role: '근력 본운동'}], // 고블렛 박스 스쿼트
  ['e09ce651-cdc3-44b7-b881-3c9ec698dc2e', {slot: '스쿼트', role: '근력 본운동'}], // 고블렛 스쿼트
  ['053f2f44-fc5f-49be-8467-a0cc97665884', {slot: '스쿼트', role: '근력 본운동'}], // 덤벨 프론트 스쿼트
  ['ce8abfa2-e0b0-4646-972b-cbc1853f6076', {slot: '스쿼트', role: '근력 본운동'}], // 덤벨 프론트랙 내로우 스쿼트
  ['3478a21a-89a0-4e3c-a0d6-efadf5ebe7f6', {slot: '스쿼트', role: '근력 본운동'}], // 랜드마인 스쿼트
  ['5beea154-647b-4c90-9f37-5de8967144b2', {slot: '스쿼트', role: '근력 본운동'}], // 레그 프레스
  ['868d711f-84fb-42f3-8693-a1e02ac725e9', {slot: '스쿼트', role: '근력 본운동'}], // 바벨 백 스쿼트
  ['51c7bf3a-fac1-4f18-85c7-5fc1efbc8b92', {slot: '스쿼트', role: '근력 본운동'}], // 바벨 프론트 스쿼트
  ['1245f132-13c1-44d5-8371-4609bdff7e16', {slot: '스쿼트', role: '등척성 보조'}], // 월 싯
  ['4d1fbb99-86c0-465b-b43f-919f2aeac7b6', {slot: '스쿼트', role: '근력 본운동'}], // 템포 맨몸 스쿼트
  ['a74d3d28-91e7-459c-bdf2-d158b688f60c', {slot: '스쿼트', role: '근력 본운동'}], // 핵 스쿼트
  ['a26a8a36-f3ba-46b4-90d6-219d05be81bd', {slot: '스텝업', role: '근력 본운동'}], // 덤벨 래터럴 스텝업
  ['3d7e1569-7ff4-4869-8da4-cf61a1566ed4', {slot: '스텝업', role: '근력 본운동'}], // 덤벨 스텝업
  ['15658205-2c66-4dd2-a6fb-439869b0e592', {slot: '스텝업', role: '근력 본운동'}], // 덤벨 피처 스텝업
  ['cdae1cd2-448b-4b00-8bd6-e0ff2f64d46c', {slot: '종아리', role: '하체 보조'}], // 덤벨 싱글렉 카프 레이즈
  ['4fddc686-0c88-47fe-9070-71e9a1e9ef4b', {slot: '종아리', role: '하체 보조'}], // 싱글렉 카프 레이즈
  ['410ac32b-75b5-4a03-99c5-6570dfc04e32', {slot: '한발 스쿼트', role: '근력 본운동'}], // 스케이터 스쿼트
  ['08a9c815-4017-4311-abc0-1cd0b0357ec1', {slot: '한발 스쿼트', role: '근력 본운동'}], // 싱글렉 박스 스쿼트
  ['0676ee85-b2fc-4781-ae96-2bd8c89fb7b0', {slot: '한발 스쿼트', role: '근력 본운동'}], // 원판 싱글렉 박스 스쿼트
  ['8a1aa457-756b-4169-9a35-4c4bf0f15623', {slot: '후면 신전', role: '하체 보조'}], // 45° 백 익스텐션
  ['6ce63658-62fe-4a42-a0af-d9e90ec3509f', {slot: '힌지', role: '근력 본운동'}], // 덤벨 RDL
  ['a20a0ef4-fe4f-4e78-821a-130fce07f85e', {slot: '힌지', role: '근력 본운동'}], // 데드리프트
  ['2f46e036-af36-4344-8158-c7d92a394abb', {slot: '힌지', role: '근력 본운동'}], // 랜드마인 RDL
  ['cae432ec-396e-47ab-b8f4-d264f73beb61', {slot: '힌지', role: '근력 본운동'}], // 바벨 RDL
  ['541919ae-c924-4374-bb7e-53c10d0ba3de', {slot: '힌지', role: '근력 본운동'}], // 밴드 스모 데드리프트
  ['e4329d32-7532-4708-914b-6e2182fe8107', {slot: '힌지', role: '안정성 보조'}], // 보수볼 싱글렉 RDL
  ['42295715-2c75-4145-bd59-7131666e808e', {slot: '힌지', role: '안정성 보조'}], // 싱글렉 RDL 3방향 리치
  ['8e82b8ae-e53f-4409-a67c-2684fa58c010', {slot: '힌지', role: '안정성 보조'}], // 싱글렉 RDL 케틀벨 핸드 패스
  ['ec84ee5c-bdd8-4dbd-b1b6-2468770c400e', {slot: '힌지', role: '근력 본운동'}], // 싱글렉 덤벨 RDL
  ['130cd92f-3bdb-4b04-90dc-07eff60f538e', {slot: '힌지', role: '근력 본운동'}], // 싱글렉 덤벨 데드스톱 RDL
  ['68f72e35-f8ca-4f99-ba5e-5ae06f4147cd', {slot: '힌지', role: '근력 본운동'}], // 싱글렉 랜드마인 RDL
  ['618b535c-df6a-404b-9c63-5e93497d5464', {slot: '힌지', role: '근력 본운동'}], // 싱글렉 메디신볼 RDL
  ['7f21e445-ee79-4d11-996a-8e1fe936b0a7', {slot: '힌지', role: '근력 본운동'}], // 이센트릭 RDL
  ['49107c6e-8fd9-4856-99f0-2c016baa9ae3', {slot: '힌지', role: '근력 본운동'}], // 케이블 풀 스루
  ['96c84dca-1611-4b0e-8937-5cca4af68bfa', {slot: '힌지', role: '근력 본운동'}], // 킥스탠드 RDL
  ['89813fa8-d852-46c3-9f09-1481f19b6a78', {slot: '힌지', role: '근력 본운동'}], // 트랩바 데드리프트
  ['0d858e85-d8aa-4fb3-9172-647ab281795c', {slot: '힌지', role: '안정성 보조'}], // 햄스트링 다이버
  ['c53acfc3-9a2d-4340-84a1-d255cbc755f6', {slot: '힙 신전', role: '근력 본운동'}], // 싱글렉 힙 쓰러스트
  ['d4890cfe-2415-42ef-b1fa-59bacf0b2400', {slot: '힙 신전', role: '근력 본운동'}], // 양발 글루트 브리지
  ['de42b84a-b7b9-47fd-9be2-be58e6b805df', {slot: '힙 신전', role: '하체 보조'}], // 하프닐링 밴드 저항 고관절 신전
  ['b7e3945e-142c-4672-86f1-fbdbcd956d74', {slot: '힙 신전', role: '근력 본운동'}], // 힙 쓰러스트
  ['1f1dfe14-6d52-4a78-8e9d-01fbf09a8e06', {slot: '대각선 펀치', role: '파워'}], // 랜드마인 펀치
  ['986c5b6a-02ef-4c1b-bda2-cf2336930db3', {slot: '등척성 힘 발휘', role: '파워'}], // 스프린터 아이소 홀드
  ['749dedba-9a69-4794-ade7-064396937d0e', {slot: '등척성 힘 발휘', role: '파워'}], // 오버커밍 미드 사이 풀
  ['3477de25-20c4-41ea-852b-cfd72a46732d', {slot: '등척성 힘 발휘', role: '파워'}], // 오버커밍 벤치 핀 프레스
  ['0fcd2b23-8ce7-4e78-b0ec-7bc5063563cf', {slot: '등척성 힘 발휘', role: '파워'}], // 오버커밍 스플릿 스쿼트 (핀 풀)
  ['4cf6f957-3408-46a5-95a5-0fa7fdcf2e3b', {slot: '등척성 힘 발휘', role: '파워'}], // 오버커밍 스플릿 스탠스 랙 프레스
  ['23a991b2-65fc-49d1-b9ca-a625ffe5b17a', {slot: '등척성 힘 발휘', role: '파워'}], // 오버커밍 쿼터 스쿼트 (핀 푸시)
  ['b8824072-2af5-4863-96ca-ffb703ad8359', {slot: '등척성 힘 발휘', role: '파워'}], // 오버커밍 한 발 카프 레이즈
  ['258c0eee-85fe-46dd-b6a1-d2639bb58345', {slot: '반복 탄성 점프', role: '파워'}], // 로우 포고 홉
  ['d4444630-9cac-4f30-95b7-eca80f4d5c61', {slot: '반복 탄성 점프', role: '파워'}], // 싱글렉 로우 포고 홉
  ['c702021c-f319-4a32-85d5-86e666bd7be1', {slot: '수직 밀기', role: '파워'}], // 바벨 푸시 프레스
  ['a80fa8a6-8854-43d9-96ad-0c5ec4152481', {slot: '수직 점프', role: '파워'}], // 덤벨 스쿼트 점프
  ['db60b7c3-4879-4c26-a86c-46bd93402777', {slot: '수직 점프', role: '파워'}], // 뎁스 점프 투 박스
  ['83c69e0d-92ba-4158-9756-722863024a00', {slot: '수직 점프', role: '파워'}], // 드롭 점프
  ['c3f69425-a15a-46be-af97-844fee949478', {slot: '수직 점프', role: '파워'}], // 무릎 꿇고 점프 → 버티컬 점프
  ['d8451540-fd85-42b2-9cf8-867f4a59b086', {slot: '수직 점프', role: '파워'}], // 바벨 시티드 박스 스쿼트 점프
  ['5b19a6d2-a9e0-4e08-9a97-4044952fba8e', {slot: '수직 점프', role: '파워'}], // 박스 점프
  ['412e7916-4db6-48c6-9f07-62849ae65e2d', {slot: '수직 점프', role: '파워'}], // 밴드 보조 스쿼트 점프
  ['dc822a45-81a6-4ae0-9edf-fc23f9869a9d', {slot: '수직 점프', role: '파워'}], // 밴드 보조 스플릿 스쿼트 점프
  ['854ee1d0-f529-4ddf-b502-20afa9a9ce8b', {slot: '수직 점프', role: '파워'}], // 불가리안 스플릿 스쿼트 점프
  ['22bccb9e-09d8-4cc4-8453-10e984fcdd76', {slot: '수직 점프', role: '파워'}], // 시티드 점프
  ['a2c755d9-8be0-4f24-b26c-293ebd7a46f3', {slot: '수직 점프', role: '파워'}], // 싱글렉 박스 점프
  ['769edef3-506d-45d8-b6c8-553380b68fa0', {slot: '수직 점프', role: '파워'}], // 제자리 수직 점프 (버티컬 점프)
  ['6569a02f-cf88-4558-a3d0-8572d24b8be0', {slot: '수직 점프', role: '파워'}], // 트랩바 점프
  ['709dce07-9632-4fc3-843c-268649f7cfb2', {slot: '수평 당기기 가속', role: '파워'}], // 스피드 밴드 로우
  ['7bdc77c5-6ea6-417e-b5df-8356e8f29eeb', {slot: '수평 당기기 가속', role: '파워'}], // 펜들레이 로우
  ['a676ba56-9ad6-4bff-b97c-68d42f7c2e51', {slot: '수평 도약', role: '파워'}], // 발 넓게 벌려 제자리 멀리뛰기 (와이드 스탠스 브로드 점프)
  ['2a9cc104-087c-4356-b146-1595a8dc7d43', {slot: '수평 도약', role: '파워'}], // 싱글렉 브로드 점프
  ['7130118f-1f0d-46de-a44b-856425d28836', {slot: '수평 도약', role: '파워'}], // 제자리 멀리뛰기 (브로드 점프)
  ['636f4f96-8e1e-47c6-b5b6-bc004d59a204', {slot: '수평 밀기 가속', role: '파워'}], // 뎁스 드롭 플라이오 푸쉬업
  ['72dfaa22-44ab-4c8d-8ef7-4a8de03d3068', {slot: '수평 밀기 가속', role: '파워'}], // 바벨 스피드 벤치 프레스
  ['f60ca4bb-9189-4034-aee8-1d4ac954351f', {slot: '수평 밀기 가속', role: '파워'}], // 박수 푸시업
  ['00e3aa2c-052a-4b01-be1e-e96aa446d58d', {slot: '수평 밀기 가속', role: '파워'}], // 밴드 보조 플라이오 푸시업
  ['c0e39a5a-b78d-48ed-b1ba-f2fd7b265009', {slot: '수평 밀기 가속', role: '파워'}], // 밴드 스피드 벤치 프레스
  ['6b204b36-d854-4b21-9619-da8a3dda0a52', {slot: '수평 밀기 가속', role: '파워'}], // 인클라인 플라이오 푸시업
  ['4a63d7ac-ffe5-46bf-821c-e680b36b06ff', {slot: '수평 밀기 가속', role: '파워'}], // 플라이오 푸시업
  ['0f9f8df6-2efb-4f85-b2db-84b966a1be94', {slot: '스쿼트 가속', role: '파워'}], // 박스 스쿼트
  ['b5251f24-fc2a-42d9-b8fa-46e01ed1c222', {slot: '스플릿 가속', role: '파워'}], // 스피드 불가리안 스플릿 스쿼트
  ['6e4874d3-5e72-4d6e-a51b-9c14b1482aaa', {slot: '스플릿 가속', role: '파워'}], // 핀 스플릿 스쿼트
  ['9d6865f5-0cde-4300-8b7c-91d1eda7321f', {slot: '슬램', role: '파워'}], // 드롭스텝 메디신볼 슬램
  ['5a2480cc-db5b-4b65-ad0c-d1d8f5317d9e', {slot: '슬램', role: '파워'}], // 메디신볼 머리 위 내리치기 (오버헤드 슬램)
  ['13ef4542-c713-493b-a5a8-1773d23720fa', {slot: '슬램', role: '파워'}], // 메디신볼 밀어 내리치기 (푸시 슬램)
  ['f7acfb47-01db-4d1b-a424-1e9204af3b42', {slot: '슬램', role: '파워'}], // 스플릿 스탠스 메디신볼 슬램 (큰 공)
  ['86ac9808-a5b5-4068-aa1a-1d35c8e2356f', {slot: '슬램', role: '파워'}], // 옆으로 뛰고 메디신볼 내리치기 (레터럴 바운드 슬램)
  ['79eaace2-be05-4fee-888c-6264366c44ae', {slot: '슬램', role: '파워'}], // 크로스오버 스텝 메디신볼 슬램
  ['d62dbd19-45b0-48de-b011-6726b02514d2', {slot: '슬램', role: '파워'}], // 회전 앞다리 슬램 (큰 공)
  ['35a1430a-8f25-4415-9aea-2ee587c1a463', {slot: '슬램', role: '파워'}], // 힌지 오버더톱 슬램 (큰 공)
  ['222ebb46-f2c0-4e58-bf8e-72e813e3746b', {slot: '역도성 동작', role: '파워'}], // 덤벨 스내치 (한 팔)
  ['9412d17a-5de9-4885-bbc8-06b21bc37d53', {slot: '역도성 동작', role: '파워'}], // 행 클린
  ['89b14e01-8ca7-4b08-a79b-bc043d6ff140', {slot: '오버헤드 던지기', role: '파워'}], // 무릎 꿇고 메디신볼 오버헤드 스로우
  ['64280713-d249-455b-b7c4-9664778de81b', {slot: '오버헤드 던지기', role: '파워'}], // 오버헤드 메디신볼 스로우
  ['7c3741e7-6bb7-4125-92fa-baebcb2a8ad0', {slot: '오버헤드 던지기', role: '파워'}], // 오버헤드 앞다리 스로우 + 모멘텀 (큰 공)
  ['cde9adcf-0e92-4930-b6ae-f5da3fe602ba', {slot: '전방 패스', role: '파워'}], // 무릎 꿇고 메디신볼 체스트 패스
  ['ff164c01-c5ed-4cbb-a8be-365438e3bcb5', {slot: '착지·감속', role: '파워'}], // 더블렉 스냅다운
  ['63605f6f-16d8-447b-8f00-f0690ad82e19', {slot: '착지·감속', role: '파워'}], // 뎁스 드롭
  ['c7fca9a6-2995-4f17-9a0a-695c474bcba6', {slot: '착지·감속', role: '파워'}], // 싱글렉 뎁스 드롭
  ['0349605f-2c46-4c2d-afec-570069dd049a', {slot: '착지·감속', role: '파워'}], // 싱글렉 스냅다운
  ['e2e78dbd-36b0-4fcf-8df9-e70fc008c954', {slot: '측면 가속', role: '파워'}], // 밴드 저항 폭발적 레터럴 런지
  ['71922c97-658b-4182-9b5c-b85d87b87008', {slot: '측면 도약', role: '파워'}], // 레터럴 점프 스틱 랜딩
  ['d800582b-00aa-475a-b2e1-c2e4616f40bd', {slot: '측면 도약', role: '파워'}], // 연속 레터럴 바운드
  ['ffbcc8f4-70a7-4671-bc5b-b9032f3da6c6', {slot: '회전 가속', role: '파워'}], // 랜드마인 회전 펀치
  ['5fba8b53-85c7-4312-b6c8-a20aa4aeda6c', {slot: '회전 가속', role: '파워'}], // 밴드 익스플로시브 힙 로테이션
  ['cae673e2-2ec1-4144-abff-38d282e95595', {slot: '회전 가속', role: '파워'}], // 스탠딩 랜드마인 로테이션
  ['a7d88c1e-91b7-4b73-9a4d-2b6a444a29b1', {slot: '회전 가속', role: '파워'}], // 스탠딩 케이블 익스플로시브 로테이션
  ['04dc6f62-31c9-44a0-98d5-a33b45362e37', {slot: '회전 가속', role: '파워'}], // 스플릿 스탠스 랜드마인 로테이션
  ['9f110adc-0c59-4c86-a5c4-83019376293f', {slot: '회전 가속', role: '파워'}], // 케이블 회전 프레스
  ['cb9009b1-df09-483a-86a7-1ae7be4bb23d', {slot: '회전 던지기', role: '파워'}], // 드롭스텝 메디신볼 회전 토스
  ['ee3bbd77-109c-434d-8f97-71d966828d53', {slot: '회전 던지기', role: '파워'}], // 레터럴 셔플 스로우 (큰 공)
  ['ec8f099c-f342-45f0-9752-ce4ae473e5c7', {slot: '회전 던지기', role: '파워'}], // 레터럴 힌지 바운드 스로우 (큰 공)
  ['27755493-40f9-4c01-b851-326b026c2101', {slot: '회전 던지기', role: '파워'}], // 메디신볼 턴 앤 번 샷풋 (밀어 던지기)
  ['d94f69e5-cf45-4abf-887c-b347b80c58a0', {slot: '회전 던지기', role: '파워'}], // 스트레치 스로우 (큰 공)
  ['8ad883fc-49b9-4b6a-ab63-244e96abe433', {slot: '회전 던지기', role: '파워'}], // 스플릿 스탠스 스로우 (큰 공)
  ['eb4df53f-ff5e-4b32-875b-af3c7d955ddb', {slot: '회전 던지기', role: '파워'}], // 싱글렉 포고 홉 메디신볼 회전 토스
  ['242d0be4-54b7-4aad-8350-a710e05d112a', {slot: '회전 던지기', role: '파워'}], // 와이드 스트레치 스로우 (큰 공)
  ['e8aa9b21-643b-4bcb-b174-18c6e1116dc4', {slot: '회전 던지기', role: '파워'}], // 크로스언더 메디신볼 회전 토스
  ['ab073000-57d0-4d15-aa9f-4a8ee188d8d7', {slot: '회전 던지기', role: '파워'}], // 힌지 홉 스로우 (작은 메디신볼)
  ['50298d2b-fd1f-4265-8b67-e95c7815335e', {slot: '힌지 가속', role: '파워'}], // 밴드 저항 데드리프트
  ['6cbff91c-05f7-4dbb-92cc-ee9aae8d8f62', {slot: '힌지 가속', role: '파워'}], // 케틀벨 스윙
  ['f7a2a626-3929-43de-b49c-04c460b0def0', {slot: '힌지 던지기', role: '파워'}], // 헤비 메디신볼 폭발적 힌지 토스 (큰 공)
]);

export const dailyRole = (id?: string) => (id ? roles.get(id) : undefined);
export const overheadPress = (id: string) => dailyRole(id)?.slot === '수직 밀기';

// 재질·장비가 다른 변형과 같은 날의 방향 한도를 모두 검사한다.
// 단측 무릎 운동은 한 자리, 수직·대각선 프레스도 한 자리로 공유한다.
function limits(slot: string): string[] {
  switch (slot) {
    // 속도만 달라진 로우가 다시 들어갈 자리를 만들지 않는다. 수직·대각선 당기기는 남긴다.
    case '수평 당기기 가속':
      return ['수평 당기기'];
    case '수평 밀기 + 삼두':
      return ['수평 밀기', '삼두'];
    case '수직 밀기':
    case '대각선 밀기':
      return ['상향 프레스'];
    case '스텝업':
    case '한발 스쿼트':
    case '런지·스플릿':
      return ['단측 하체'];
    default:
      return [slot];
  }
}

const seats = new Map([...roles].map(([id, x]) => [id, limits(x.slot)]));
// 보강, 코어, 교체 후보에도 같은 기준을 쓴다. 일일 칸은 달라도 같은 자세인 경우다.
function overlaps(hold: string, other: string) {
  const seat = roles.get(other)?.slot;
  if (hold === HOLD.heel && seat === '힙 신전') return true;
  if (hold === HOLD.bridge && seat === '무릎 굴곡') return true;
  if (hold === HOLD.wall && other === 'c875882f-fae9-4a20-9bb3-5ba8ba1ccc5f') return true;
  if (hold === HOLD.side && seat === '고관절 내전' && movement(other).support === '상지 지지') return true;
  if ((hold === HOLD.split || hold === HOLD.lateral) &&
      (seat === '스플릿 가속' || other === '0fcd2b23-8ce7-4e78-b0ec-7bc5063563cf')) return true;
  if (hold === HOLD.push && seat === '수평 밀기 가속') return true;
  const core = coreProfiles.get(hold);
  if (core) return core.role === coreProfiles.get(other)?.role;
  const occupied = seats.get(other);
  return !!occupied && !!seats.get(hold)?.some(x => occupied.includes(x));
}

export function holdConflict(id: string, taken: ReadonlySet<string>): boolean {
  for (const other of taken) {
    if ((isHold(id) && overlaps(id, other)) || (isHold(other) && overlaps(other, id))) return true;
  }
  return false;
}

export function dailyTaken(id: string, taken: ReadonlySet<string>): boolean {
  const wanted = seats.get(id);
  if (taken.has(id) || variantTaken(id, taken) || holdConflict(id, taken)) return true;
  if (!wanted) return false;
  for (const key of taken) {
    const used = seats.get(key);
    if (used && wanted.some((slot) => used.includes(slot))) return true;
  }
  return false;
}

// 라이브러리의 덤벨 푸시 프레스도 일일 추천과 파워 처방에서만 파워로 해석한다.
export function dailyExercise<T extends { id?: string; category: string }>(ex: T): T {
  return ex.category === '상체 스트렝스' && dailyRole(ex.id)?.role === '파워'
    ? { ...ex, category: '파워' }
    : ex;
}
