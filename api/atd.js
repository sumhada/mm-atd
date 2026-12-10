/**
 * Mattermost /atd - SSAFY 출결 도우미
 * 출처: Notion "출결 기준 가이드" + 판정 기준표 (2026-12-09 확정본)
 * 사용: /atd → 전체표, /atd 자격증 → 해당 행만
 * 기준을 바꾸면 출결알림 Apps Script(FIX_RULES·DETAIL)도 같이 고칠 것.
 * 요청 메소드: POST / 응답: 나만 보이기(ephemeral)
 */

const FORM_URL = 'https://edu.ssafy.com/edu/mycampus/attendance/attendanceClassList.do';
const GUIDE_URL = 'https://edu.ssafy.com/edu/board/notice/detail.do?brdItmSeq=121977';

const G = '🟢 공가';
const S = '🟡 사유';
const I = '🟠 임의';
const ABS = '⚫ 결석';

// [사유(조건), 판정, 증빙, 검색 키워드] — 한 행에 판정 하나만.
const SECTIONS = [
  {
    cat: '🤒 질병',
    note: '진료확인서 등 **증빙이 있어야 사유**, 없으면 임의 · 사유결석 15일 이상 출결위험군, 20일 이상 퇴소대상',
    rows: [
      ['병원 진료 (정신건강의학과 포함)', S, '진료확인서·통원확인서·진단서 中 1', '병원 아파 진료 치과'],
      ['병원 입원', S, '진료확인서·입원확인서', '병원 입원 아파'],
      ['독감·유행성 질환 (격리 시 그 기간)', S, '진료확인서 (격리 시 소견서)', '병원 독감 코로나 감기 아파'],
      ['몸이 안 좋지만 병원 안 감 · 증빙 없음', I, '-', '병원 아파 몸 컨디션'],
      ['가족 병원 동행', I, '-', '병원 동행 가족'],
      ['국가건강검진·예방접종', I, '- (주말 예약 가능)', '병원 건강검진 검진 백신 접종'],
    ],
  },
  {
    cat: '💼 취업',
    note: '면접·인적성·코테·채용검진 **공가는 월 3회** → 넘으면 사유 2회 → 그다음 임의 · 주말·일과 후 응시 가능해도 공가',
    rows: [
      ['면접', G, '면접확인서', '취업 면접'],
      ['인적성·AI역량·직무테스트', G, '응시 요청 메일 + 완료 캡처', '취업 인적성 역량 적성 직무 과제 ACT SKCT'],
      ['코딩테스트', G, '응시 요청 메일 + 완료 캡처', '취업 코테 코딩'],
      ['채용검진', G, '검진확인서', '취업 검진 신체검사'],
      ['인적성·코테 사전점검', S, '사전점검 요청 메일', '취업 사전점검 인적성 코테 코딩'],
      ['취업박람회·채용설명회', I, '-', '취업 박람회 설명회 잡페어'],
      ['국민취업지원제도 상담', I, '-', '취업 국취 국민취업 상담'],
    ],
  },
  {
    cat: '📜 자격증·대회',
    note: '취업 공가 월 3회 한도와 **별개**',
    rows: [
      ['자격증 — 국가자격 (정처기·빅분기 포함)', G, '응시 확인서', '자격증 시험 정처기 정보처리기사 빅분기 빅데이터 기사'],
      ['자격증 — 그 외', S, '응시 확인서', '자격증 시험'],
      ['자격증 — 오픽·AWS', I, '-', '자격증 시험 오픽 opic aws'],
      ['경진대회·공모전 — 정부·SSAFY 연계', G, '참여확인서', '경진대회 공모전 대회'],
      ['경진대회·공모전 — 일반', S, '참여확인서', '경진대회 공모전 대회'],
      ['경진대회·공모전 — 사설', I, '-', '경진대회 공모전 대회'],
      ['해커톤 (한 해커톤당 1회)', S, '참여확인서·이름표·본인 사진', '해커톤 대회'],
      ['같은 해커톤 2회째부터', I, '-', '해커톤 대회'],
      ['컨퍼런스 — SW·AI + 대기업 주최/코엑스', S, '방문 문자·이름표·티켓 + 본인 사진', '컨퍼런스 세미나 박람회 전시'],
      ['컨퍼런스·박람회 — 그 외', I, '-', '컨퍼런스 세미나 박람회 전시'],
    ],
  },
  {
    cat: '💐 경조사',
    note: '장례는 **사유에 관계를 꼭 적어 주세요** (예: 외조모상)',
    rows: [
      ['결혼 (워킹데이 5일)', G, '혼인증명서·청첩장', '경조사 결혼'],
      ['장례 — 조부모·부모·형제 (3일)', G, '장례확인서·사망확인서', '경조사 장례 부고 상'],
      ['장례 — 백숙부모 (3일)', S, '장례확인서·사망확인서', '경조사 장례 부고 상'],
      ['장례 — 3촌 외', I, '-', '경조사 장례 부고 상'],
      ['졸업식·학위복·학위증 (연 1회, 셋 중 하나)', G, '일정 안내문 + 본인 사진', '경조사 졸업 학위'],
    ],
  },
  {
    cat: '🎖 국가소집',
    rows: [
      ['예비군·민방위 (소요일수만큼)', G, '참여증·교육훈련필증', '예비군 민방위 국가소집'],
    ],
  },
  {
    cat: '🚇 교통',
    rows: [
      ['지하철 연착 10분 이상', S, '지연증명서 + 교통카드 내역(일자·시간·역)', '교통 지하철 연착 지각'],
      ['버스 사고', S, '사고확인서·지연증명서·뉴스', '교통 버스 사고 연착 지각'],
      ['지하철 증빙 없음 · 버스 단순 지연', I, '-', '교통 지하철 버스 연착 지각'],
    ],
  },
  {
    cat: '⏰ 개인',
    rows: [
      ['입실 미클릭', I, '출결변경 소명 (결석 → 지각)', '입실 미클릭 지각'],
      ['퇴실 미클릭', I, '출결변경 소명 필수 (결석 → 조퇴)', '퇴실 미클릭 조퇴'],
      ['개인 사정 (은행·관공서·이사·여행·늦잠·면접 준비)', I, '-', '개인 은행 관공서 여행 늦잠 지각 이사'],
      ['MEETUP 행사일 조퇴', ABS, '-', '밋업 meetup 행사 조퇴'],
    ],
  },
];

const HEAD = [
  '### 🚨 SSAFY 출결 기준',
  '> 💸 **지원금 차감** — 지각·조퇴·외출 3회(사유·임의 무관) = 1일치 일할 차감 · 결석은 1회마다 1일 차감 (공가 제외)',
  '> ⚠️ **임의 누적** — 임의 지각·조퇴·외출 월 3회 = 임의결석 1회 · 임의결석 재학 1년 3회 = 출결위험군(학사규정준수확인서) · 4회 = 퇴소 가능',
];

const FOOTER = [
  '---',
  '📝 소명 제출: ' + FORM_URL,
  '📘 출결 소명 가이드: ' + GUIDE_URL,
  '',
  '_표에 없는 사유이거나 판단이 어려우면 담당 프로에게 문의해 주세요._',
];

const rowLine = (r) => '| ' + r[0] + ' | ' + r[1] + ' | ' + r[2] + ' |';

// 분류마다 표를 따로 그리면 Mattermost가 표마다 열 너비를 다르게 잡음 → 표 하나에 분류 행을 끼워 넣음.
function render(title, secs, hint) {
  const L = [title, HEAD[1], HEAD[2]];
  const notes = secs.filter((x) => x.sec.note);
  if (notes.length) {
    L.push('', '**📌 분류별 공통 규칙**');
    notes.forEach((x) => L.push('- ' + x.sec.cat + ' — ' + x.sec.note));
  }
  L.push('', '| 사유 | 판정 | 증빙 |', '| --- | --- | --- |');
  secs.forEach((x) => {
    L.push('| **' + x.sec.cat + '** | | |');
    x.rows.forEach((r) => L.push(rowLine(r)));
  });
  if (hint) L.push('', hint);
  L.push('');
  return L.concat(FOOTER).join('\n');
}

function build() {
  return render(HEAD[0], SECTIONS.map((sec) => ({ sec, rows: sec.rows })),
    '💡 `/atd 자격증` `/atd 지각`처럼 사유를 붙이면 해당 기준만 보여요.');
}

// 공백·대소문자 무시: '정보처리 기사' = '정보처리기사'
const norm = (s) => s.replace(/\s+/g, '').toLowerCase();

function search(q) {
  const k = norm(q);
  // 분류 제목(sec.cat)은 비교하지 않음 — '자격증'이 분류 전체(대회·해커톤 등)를 끌어오지 않게.
  const secs = SECTIONS.map((sec) => ({
    sec,
    rows: sec.rows.filter((r) => norm(r[0] + r[3]).includes(k)),
  })).filter((x) => x.rows.length);
  if (!secs.length) {
    return ['### 🔍 ' + q + ' — 못 찾았어요',
      '예: `/atd 자격증` `/atd 면접` `/atd 지각` `/atd 병원` `/atd 장례` · 전체 표는 `/atd`', '']
      .concat(FOOTER).join('\n');
  }
  return render('### 🚨 출결 기준 — ' + q, secs);
}

export default function handler(req, res) {
  const body = req.body || {};
  // Mattermost 슬래시 명령 토큰. 환경변수 MM_TOKEN 이 있을 때만 검사.
  if (process.env.MM_TOKEN && body.token !== process.env.MM_TOKEN) {
    return res.status(401).end();
  }
  try {
    const q = String(body.text || '').trim();
    return res.status(200).json({
      response_type: 'ephemeral',
      username: '출결도우미',
      text: q ? search(q) : build(),
    });
  } catch (e) {
    return res.status(200).json({
      response_type: 'ephemeral',
      text: '⚠️ 오류\n```\n' + (e && e.stack ? e.stack : String(e)) + '\n```',
    });
  }
}
