/** Dates are civil YYYY-MM-DD keys and do not depend on the device time zone. */
const FIXED_HOLIDAYS: Readonly<Record<string, string>> = {
  '01-01': '신정',
  '03-01': '삼일절',
  '05-05': '어린이날',
  '06-06': '현충일',
  '08-15': '광복절',
  '10-03': '개천절',
  '10-09': '한글날',
  '12-25': '성탄절',
};

const LUNAR_AND_ADDITIONAL: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  // KASI date tables and subsequently announced holidays.
  // https://astro.kasi.re.kr/life/post/almanac
  '2023': {
    '01-21': '설 연휴', '01-22': '설날', '01-23': '설 연휴', '01-24': '설 대체공휴일',
    '05-27': '부처님오신날', '05-29': '부처님오신날 대체공휴일',
    '09-28': '추석 연휴', '09-29': '추석', '09-30': '추석 연휴', '10-02': '임시공휴일',
  },
  '2024': {
    '02-09': '설 연휴', '02-10': '설날', '02-11': '설 연휴', '02-12': '설 대체공휴일',
    '04-10': '국회의원선거일', '05-06': '어린이날 대체공휴일', '05-15': '부처님오신날',
    '09-16': '추석 연휴', '09-17': '추석', '09-18': '추석 연휴', '10-01': '국군의 날 임시공휴일',
  },
  '2025': {
    '01-27': '임시공휴일', '01-28': '설 연휴', '01-29': '설날', '01-30': '설 연휴',
    '03-03': '삼일절 대체공휴일', '05-05': '어린이날·부처님오신날', '05-06': '대체공휴일',
    '06-03': '대통령선거일', '10-05': '추석 연휴', '10-06': '추석', '10-07': '추석 연휴', '10-08': '추석 대체공휴일',
  },
  // https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=202
  '2026': {
    '02-16': '설 연휴', '02-17': '설날', '02-18': '설 연휴', '03-02': '삼일절 대체공휴일',
    '05-24': '부처님오신날', '05-25': '부처님오신날 대체공휴일', '06-03': '전국동시지방선거일',
    '08-17': '광복절 대체공휴일', '09-24': '추석 연휴', '09-25': '추석', '09-26': '추석 연휴', '10-05': '개천절 대체공휴일',
  },
  // https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=431
  '2027': {
    '02-06': '설 연휴', '02-07': '설날', '02-08': '설 연휴', '02-09': '설 대체공휴일',
    '05-03': '노동절 대체공휴일', '05-13': '부처님오신날', '07-19': '제헌절 대체공휴일',
    '08-16': '광복절 대체공휴일', '09-14': '추석 연휴', '09-15': '추석', '09-16': '추석 연휴',
    '10-04': '개천절 대체공휴일', '10-11': '한글날 대체공휴일', '12-27': '성탄절 대체공휴일',
  },
  // KASI's preliminary calendar. Replace with the almanac when published.
  // https://astro.kasi.re.kr/kor/life/post/calendarData?search_year=2028
  '2028': {
    '01-26': '설 연휴', '01-27': '설날', '01-28': '설 연휴', '04-12': '국회의원선거일',
    '05-02': '부처님오신날', '10-02': '추석 연휴', '10-03': '개천절·추석',
    '10-04': '추석 연휴', '10-05': '대체공휴일',
  },
};

export function koreanHolidayOf(day: string): string | undefined {
  const year = day.slice(0, 4);
  const monthDay = day.slice(5);
  if (year >= '2026') {
    if (monthDay === '05-01') return '노동절';
    if (monthDay === '07-17') return '제헌절';
  }
  return LUNAR_AND_ADDITIONAL[year]?.[monthDay] ?? FIXED_HOLIDAYS[monthDay];
}

export function calendarDayTone(day: string): 'red' | 'blue' | 'normal' {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || koreanHolidayOf(day)) return 'red';
  return weekday === 6 ? 'blue' : 'normal';
}
