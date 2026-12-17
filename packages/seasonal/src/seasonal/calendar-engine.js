/**
 * Zero-dependency timezone-aware 24 Solar Terms, 1900-2100 Chinese Lunar calendar,
 * Gregorian Easter, and Hemisphere-adaptive seasonal snapshot resolver.
 */
/**
 * Standard compressed Chinese Lunar table for years 1900..2100 (201 entries).
 * Bit layout per entry:
 * - bits 0..3: leap month number (0 if none, 1..12)
 * - bits 4..15: month sizes for lunar months 12..1 (1 = 30 days, 0 = 29 days)
 * - bit 16: leap month size (1 = 30 days, 0 = 29 days)
 */
const LUNAR_INFO_1900_2100 = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, 0x04ae0,
    0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, 0x04970, 0x0a4b0,
    0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, 0x06566, 0x0d4a0, 0x0ea50,
    0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, 0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0,
    0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, 0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0,
    0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, 0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260,
    0x0f263, 0x0d950, 0x05b57, 0x056a0, 0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558,
    0x0b540, 0x0b6a0, 0x195a6, 0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46,
    0x0ab60, 0x09570, 0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5,
    0x092e0, 0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, 0x07954,
    0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, 0x05aa0, 0x076a3,
    0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, 0x0b5a0, 0x056d0, 0x055b2,
    0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, 0x14b63, 0x09370, 0x049f8, 0x04970,
    0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, 0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0,
    0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, 0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50,
    0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, 0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60,
    0x0a570, 0x054e4, 0x0d160, 0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0,
    0x0d150, 0x0f252, 0x0d520,
];
const LUNAR_MONTH_NAMES_ZH = [
    "",
    "正月",
    "二月",
    "三月",
    "四月",
    "五月",
    "六月",
    "七月",
    "八月",
    "九月",
    "十月",
    "冬月",
    "腊月",
];
const LUNAR_DAY_NAMES_ZH = [
    "",
    "初一",
    "初二",
    "初三",
    "初四",
    "初五",
    "初六",
    "初七",
    "初八",
    "初九",
    "初十",
    "十一",
    "十二",
    "十三",
    "十四",
    "十五",
    "十六",
    "十七",
    "十八",
    "十九",
    "二十",
    "廿一",
    "廿二",
    "廿三",
    "廿四",
    "廿五",
    "廿六",
    "廿七",
    "廿八",
    "廿九",
    "三十",
];
const SOUTHERN_TIMEZONE_PREFIXES = [
    "Australia/",
    "Antarctica/",
    "America/Argentina/",
    "Brazil/",
    "Chile/",
];
const SOUTHERN_EXACT_TIMEZONES = new Set([
    // Africa (south of equator)
    "Africa/Blantyre",
    "Africa/Brazzaville",
    "Africa/Bujumbura",
    "Africa/Dar_es_Salaam",
    "Africa/Gaborone",
    "Africa/Harare",
    "Africa/Johannesburg",
    "Africa/Kigali",
    "Africa/Kinshasa",
    "Africa/Luanda",
    "Africa/Lubumbashi",
    "Africa/Lusaka",
    "Africa/Maputo",
    "Africa/Maseru",
    "Africa/Mbabane",
    "Africa/Nairobi",
    "Africa/Windhoek",
    // South America (south of equator)
    "America/Araguaina",
    "America/Asuncion",
    "America/Bahia",
    "America/Belem",
    "America/Buenos_Aires",
    "America/Campo_Grande",
    "America/Catamarca",
    "America/Cordoba",
    "America/Coyhaique",
    "America/Cuiaba",
    "America/Eirunepe",
    "America/Fortaleza",
    "America/Guayaquil",
    "America/Jujuy",
    "America/La_Paz",
    "America/Lima",
    "America/Maceio",
    "America/Manaus",
    "America/Mendoza",
    "America/Montevideo",
    "America/Noronha",
    "America/Porto_Velho",
    "America/Punta_Arenas",
    "America/Recife",
    "America/Rio_Branco",
    "America/Santarem",
    "America/Santiago",
    "America/Sao_Paulo",
    // Asia (south of equator)
    "Asia/Dili",
    "Asia/Jakarta",
    "Asia/Jayapura",
    "Asia/Makassar",
    "Asia/Pontianak",
    // Atlantic / Indian / Pacific (south of equator)
    "Atlantic/South_Georgia",
    "Atlantic/St_Helena",
    "Atlantic/Stanley",
    "Indian/Antananarivo",
    "Indian/Chagos",
    "Indian/Christmas",
    "Indian/Cocos",
    "Indian/Comoro",
    "Indian/Kerguelen",
    "Indian/Mahe",
    "Indian/Mauritius",
    "Indian/Mayotte",
    "Indian/Reunion",
    "Pacific/Apia",
    "Pacific/Auckland",
    "Pacific/Bougainville",
    "Pacific/Chatham",
    "Pacific/Easter",
    "Pacific/Efate",
    "Pacific/Enderbury",
    "Pacific/Fakaofo",
    "Pacific/Fiji",
    "Pacific/Funafuti",
    "Pacific/Galapagos",
    "Pacific/Gambier",
    "Pacific/Guadalcanal",
    "Pacific/Kanton",
    "Pacific/Marquesas",
    "Pacific/Nauru",
    "Pacific/Niue",
    "Pacific/Norfolk",
    "Pacific/Noumea",
    "Pacific/Pago_Pago",
    "Pacific/Pitcairn",
    "Pacific/Port_Moresby",
    "Pacific/Rarotonga",
    "Pacific/Tahiti",
    "Pacific/Tongatapu",
    "Pacific/Wallis",
    "NZ",
    "NZ-CHAT",
]);
function resolveHostTimeZone(override) {
    if (typeof override === "string" && override.trim().length > 0) {
        return override.trim();
    }
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    }
    catch {
        return "UTC";
    }
}
function detectHemisphereFromTimeZone(timeZone) {
    const normalized = timeZone.trim();
    if (SOUTHERN_EXACT_TIMEZONES.has(normalized)) {
        return "south";
    }
    for (const prefix of SOUTHERN_TIMEZONE_PREFIXES) {
        if (normalized.startsWith(prefix)) {
            return "south";
        }
    }
    return "north";
}
function flipSeasonForSouthernHemisphere(season) {
    switch (season) {
        case "spring":
            return "autumn";
        case "summer":
            return "winter";
        case "autumn":
            return "spring";
        case "winter":
            return "summer";
    }
}
function resolveLocalCalendarDate(now, timeZone) {
    const tz = resolveHostTimeZone(timeZone);
    try {
        const formatter = new Intl.DateTimeFormat("en-US", {
            timeZone: tz,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            hour12: false,
        });
        const parts = formatter.formatToParts(now);
        const getNum = (type, fallback) => {
            const hit = parts.find((p) => p.type === type)?.value;
            const parsed = hit ? Number.parseInt(hit, 10) : Number.NaN;
            return Number.isFinite(parsed) ? parsed : fallback;
        };
        const rawHour = getNum("hour", now.getHours());
        return {
            year: getNum("year", now.getFullYear()),
            month: getNum("month", now.getMonth() + 1),
            day: getNum("day", now.getDate()),
            hour: rawHour === 24 ? 0 : rawHour,
            timeZone: tz,
        };
    }
    catch {
        return {
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            day: now.getDate(),
            hour: now.getHours(),
            timeZone: "UTC",
        };
    }
}
/**
 * Compute apparent ecliptic solar longitude in degrees [0, 360) for a UTC timestamp
 * (Meeus low-precision formula, accurate to ~0.01° / < 15 minutes for all 24 solar terms).
 */
function computeSolarLongitudeDeg(date) {
    const jd = date.getTime() / 86_400_000 + 2_440_587.5;
    const n = jd - 2_451_545.0; // days since J2000.0
    const L = (((280.46 + 0.9856474 * n) % 360) + 360) % 360;
    const gDeg = (((357.528 + 0.9856003 * n) % 360) + 360) % 360;
    const g = (gDeg * Math.PI) / 180;
    const lambda = L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g);
    return ((lambda % 360) + 360) % 360;
}
function solarTermBucketAt(date) {
    const deg = computeSolarLongitudeDeg(date);
    return Math.floor(((((deg - 285) % 360) + 360) % 360) / 15) % 24;
}
function resolveTzOffsetMsAt(utcMs, timeZone) {
    try {
        const formatter = new Intl.DateTimeFormat("en-US", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
        });
        const parts = formatter.formatToParts(new Date(utcMs));
        const getNum = (type, fallback) => {
            const hit = parts.find((p) => p.type === type)?.value;
            const parsed = hit ? Number.parseInt(hit, 10) : Number.NaN;
            return Number.isFinite(parsed) ? parsed : fallback;
        };
        const y = getNum("year", 1970);
        const m = getNum("month", 1);
        const d = getNum("day", 1);
        const rawH = getNum("hour", 0);
        const h = rawH === 24 ? 0 : rawH;
        const min = getNum("minute", 0);
        const sec = getNum("second", 0);
        const wallAsUtc = Date.UTC(y, m - 1, d, h, min, sec);
        return wallAsUtc - Math.floor(utcMs / 1000) * 1000;
    }
    catch {
        return 0;
    }
}
function localWallToUtc(year, month, day, hour, minute, second, timeZone) {
    const targetWallUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    let utc = targetWallUtc - resolveTzOffsetMsAt(targetWallUtc, timeZone);
    utc = targetWallUtc - resolveTzOffsetMsAt(utc, timeZone);
    return new Date(utc);
}
/**
 * Resolve the active 24 Solar Term at the given timestamp, plus whether the local calendar day
 * crosses that term's exact 15° boundary.
 */
function resolveSolarTerm(now, timeZone) {
    const local = resolveLocalCalendarDate(now, timeZone);
    const localStartUtc = localWallToUtc(local.year, local.month, local.day, 0, 0, 0, local.timeZone);
    const localMidUtc = localWallToUtc(local.year, local.month, local.day, 12, 0, 0, local.timeZone);
    const nextLocalDate = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
    const nextLocalStartUtc = localWallToUtc(
        nextLocalDate.getUTCFullYear(),
        nextLocalDate.getUTCMonth() + 1,
        nextLocalDate.getUTCDate(),
        0, 0, 0,
        local.timeZone,
    );
    const lonMid = computeSolarLongitudeDeg(localMidUtc);
    // Sample instants just before each local midnight (instead of 00:00:00 and 23:59:59) so a
    // term boundary landing exactly at 00:00:00 or within the final second still belongs to
    // exactly one civil day and cannot skip its exact-day festival (e.g. Qingming).
    const startBucketBefore = solarTermBucketAt(new Date(localStartUtc.getTime() - 1));
    const endBucketBeforeNext = solarTermBucketAt(new Date(nextLocalStartUtc.getTime() - 1));
    const isExactDay = startBucketBefore !== endBucketBeforeNext;
    const activeBucket = isExactDay ? solarTermBucketAt(nextLocalStartUtc) : solarTermBucketAt(localMidUtc);
    return {
        term: SOLAR_TERMS[activeBucket] ?? SOLAR_TERMS[0],
        isExactDay,
        longitudeDeg: lonMid,
    };
}
function lunarLeapMonth(year) {
    return (LUNAR_INFO_1900_2100[year - 1900] ?? 0) & 0xf;
}
function lunarLeapMonthDays(year) {
    if (lunarLeapMonth(year) === 0)
        return 0;
    return ((LUNAR_INFO_1900_2100[year - 1900] ?? 0) & 0x10000) !== 0 ? 30 : 29;
}
function lunarMonthDays(year, month) {
    return ((LUNAR_INFO_1900_2100[year - 1900] ?? 0) & (0x10000 >> month)) !== 0 ? 30 : 29;
}
function lunarYearDays(year) {
    const info = LUNAR_INFO_1900_2100[year - 1900] ?? 0;
    let sum = 348; // 12 * 29
    for (let bit = 0x8000; bit > 0x8; bit >>= 1) {
        if ((info & bit) !== 0)
            sum += 1;
    }
    return sum + lunarLeapMonthDays(year);
}
let chineseLunarFormatterCache;
function getChineseLunarFormatter() {
    if (chineseLunarFormatterCache !== undefined)
        return chineseLunarFormatterCache;
    try {
        const fmt = new Intl.DateTimeFormat("en-u-ca-chinese", {
            year: "numeric",
            month: "numeric",
            day: "numeric",
            timeZone: "UTC",
        });
        const resolved = fmt.resolvedOptions();
        chineseLunarFormatterCache = resolved && resolved.calendar === "chinese" ? fmt : null;
    }
    catch {
        chineseLunarFormatterCache = null;
    }
    return chineseLunarFormatterCache;
}
function readIcuChineseLunarYmd(fmt, utcNoonMs) {
    const parts = fmt.formatToParts(new Date(utcNoonMs));
    const monthStr = parts.find((p) => p.type === "month")?.value || "";
    const dayStr = parts.find((p) => p.type === "day")?.value || "";
    const yearStr = parts.find((p) => p.type === "relatedYear" || p.type === "year")?.value || "";
    const lunarMonth = Number.parseInt(monthStr, 10);
    const lunarDay = Number.parseInt(dayStr, 10);
    const lunarYear = Number.parseInt(yearStr, 10);
    if (!Number.isFinite(lunarMonth) || !Number.isFinite(lunarDay) || !Number.isFinite(lunarYear)) {
        return null;
    }
    return {
        year: lunarYear,
        month: lunarMonth,
        day: lunarDay,
        isLeapMonth: monthStr.endsWith("bis"),
    };
}
/**
 * Convert a Gregorian calendar date (1900-01-31 through 2100-12-31) to Chinese Lunar date.
 */
function solarToLunar(year, month, day) {
    if (year < 1900 || year > 2100)
        return null;
    const targetUtc = Date.UTC(year, month - 1, day);
    if (targetUtc < Date.UTC(1900, 0, 31))
        return null;
    const fmt = getChineseLunarFormatter();
    let lunarYear = 0;
    let lunarMonth = 0;
    let lunarDay = 0;
    let isLeapMonth = false;
    let isLunarNewYearEve = false;
    if (fmt) {
        const curNoon = targetUtc + 43_200_000;
        const cur = readIcuChineseLunarYmd(fmt, curNoon);
        if (cur) {
            lunarYear = cur.year;
            lunarMonth = cur.month;
            lunarDay = cur.day;
            isLeapMonth = cur.isLeapMonth;
            if (!isLeapMonth && lunarMonth === 12 && lunarDay >= 29) {
                const next = readIcuChineseLunarYmd(fmt, curNoon + 86_400_000);
                isLunarNewYearEve = Boolean(next && !next.isLeapMonth && next.month === 1 && next.day === 1);
            }
        }
    }
    if (lunarYear === 0) {
        let offset = Math.round((targetUtc - Date.UTC(1900, 0, 31)) / 86_400_000);
        if (offset < 0)
            return null;
        lunarYear = 1900;
        for (; lunarYear <= 2100; lunarYear += 1) {
            const daysInYear = lunarYearDays(lunarYear);
            if (offset < daysInYear)
                break;
            offset -= daysInYear;
        }
        if (lunarYear > 2100)
            return null;
        const leap = lunarLeapMonth(lunarYear);
        const months = [];
        for (let mo = 1; mo <= 12; mo += 1) {
            months.push({ month: mo, isLeap: false, days: lunarMonthDays(lunarYear, mo) });
            if (leap === mo) {
                months.push({ month: mo, isLeap: true, days: lunarLeapMonthDays(lunarYear) });
            }
        }
        lunarMonth = 1;
        isLeapMonth = false;
        for (const entry of months) {
            if (offset < entry.days) {
                lunarMonth = entry.month;
                isLeapMonth = entry.isLeap;
                break;
            }
            offset -= entry.days;
        }
        lunarDay = offset + 1;
        const twelfthMonthDays = lunarMonthDays(lunarYear, 12);
        isLunarNewYearEve = !isLeapMonth && lunarMonth === 12 && lunarDay === twelfthMonthDays;
    }
    const monthLabel = `${isLeapMonth ? "闰" : ""}${LUNAR_MONTH_NAMES_ZH[lunarMonth] ?? `${lunarMonth}月`}`;
    const dayLabel = LUNAR_DAY_NAMES_ZH[lunarDay] ?? `${lunarDay}`;
    return {
        year: lunarYear,
        month: lunarMonth,
        day: lunarDay,
        isLeapMonth,
        isLunarNewYearEve,
        labelZh: `${monthLabel}${dayLabel}`,
    };
}
/** Anonymous Gregorian Meeus/Jones/Butcher Easter algorithm. */
function resolveEasterMonthDay(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return { month, day };
}
function resolveFestivalForDate(input) {
    const { year, month, day } = input.localDate;
    const lunar = input.lunarDate;
    // 0. Festival scope "off" suppresses every automatic festival, including New Year's Day.
    if (input.scope === "off")
        return null;
    // 1. Universal New Year's Day (Jan 1) — independent of Chinese/Western scope
    if (month === 1 && day === 1) {
        return FESTIVALS_CATALOG["new-year"];
    }
    const allowChinese = input.scope === "all" || input.scope === "chinese";
    const allowWestern = input.scope === "all" || input.scope === "western";
    // 2. Chinese traditional festivals (lunar + Qingming)
    if (allowChinese) {
        if (lunar &&
            (lunar.isLunarNewYearEve ||
                (!lunar.isLeapMonth && lunar.month === 1 && lunar.day >= 1 && lunar.day <= 7))) {
            return FESTIVALS_CATALOG["spring-festival"];
        }
        if (lunar && !lunar.isLeapMonth && lunar.month === 1 && lunar.day === 15) {
            return FESTIVALS_CATALOG["lantern-festival"];
        }
        if (input.solarTermId === "qingming" && input.isSolarTermDay) {
            return FESTIVALS_CATALOG.qingming;
        }
        if (lunar && !lunar.isLeapMonth && lunar.month === 5 && lunar.day === 5) {
            return FESTIVALS_CATALOG["dragon-boat"];
        }
        if (lunar && !lunar.isLeapMonth && lunar.month === 7 && lunar.day === 7) {
            return FESTIVALS_CATALOG.qixi;
        }
        if (lunar && !lunar.isLeapMonth && lunar.month === 8 && lunar.day === 15) {
            return FESTIVALS_CATALOG["mid-autumn"];
        }
        if (lunar && !lunar.isLeapMonth && lunar.month === 9 && lunar.day === 9) {
            return FESTIVALS_CATALOG["double-ninth"];
        }
    }
    // 3. Western festivals
    if (allowWestern) {
        if (month === 2 && day === 14) {
            return FESTIVALS_CATALOG.valentines;
        }
        const easter = resolveEasterMonthDay(year);
        if (month === easter.month && (day === easter.day || day === easter.day - 1)) {
            return FESTIVALS_CATALOG.easter;
        }
        if ((month === 10 && (day === 30 || day === 31)) || (month === 11 && day === 1)) {
            return FESTIVALS_CATALOG.halloween;
        }
        if (month === 12 && day >= 23 && day <= 26) {
            return FESTIVALS_CATALOG.christmas;
        }
    }
    return null;
}
const PREVIEW_FESTIVAL_BASE_SEASON = {
    "spring-festival": { season: "winter", solarTermId: "lichun" },
    "lantern-festival": { season: "spring", solarTermId: "yushui" },
    qingming: { season: "spring", solarTermId: "qingming" },
    "dragon-boat": { season: "summer", solarTermId: "mangzhong" },
    qixi: { season: "summer", solarTermId: "liqiu" },
    "mid-autumn": { season: "autumn", solarTermId: "qiufen" },
    "double-ninth": { season: "autumn", solarTermId: "hanlu" },
    "new-year": { season: "winter", solarTermId: "xiaohan" },
    valentines: { season: "spring", solarTermId: "lichun" },
    easter: { season: "spring", solarTermId: "chunfen" },
    halloween: { season: "autumn", solarTermId: "shuangjiang" },
    christmas: { season: "winter", solarTermId: "dongzhi" },
};
const PREVIEW_SEASON_SOLAR_TERM = {
    spring: "chunfen",
    summer: "xiazhi",
    autumn: "qiufen",
    winter: "daxue",
};
function findSolarTermById(id) {
    return SOLAR_TERMS.find((item) => item.id === id) ?? SOLAR_TERMS[0];
}
/**
 * Resolve the complete seasonal + solar term + festival scene snapshot for Prismux UI & pet plugins.
 */
function resolveSeasonalSnapshot(input = {}) {
    const now = input.now ?? new Date();
    const cfg = normalizeSeasonalAtmosphereConfig(input.config, DEFAULT_SEASONAL_ATMOSPHERE_CONFIG);
    const localDate = resolveLocalCalendarDate(now, input.timeZone);
    const hemisphere = cfg.hemisphere === "auto" ? detectHemisphereFromTimeZone(localDate.timeZone) : cfg.hemisphere;
    const lunarDate = solarToLunar(localDate.year, localDate.month, localDate.day);
    const liveSolar = resolveSolarTerm(now, localDate.timeZone);
    let seasonId = hemisphere === "south"
        ? flipSeasonForSouthernHemisphere(liveSolar.term.seasonNorth)
        : liveSolar.term.seasonNorth;
    let solarTerm = liveSolar.term;
    let isSolarTermDay = liveSolar.isExactDay;
    let festival = null;
    let isPreview = false;
    if (cfg.previewOverride !== null) {
        isPreview = true;
        if (cfg.previewOverride.startsWith("season:")) {
            const forcedSeason = cfg.previewOverride.slice("season:".length);
            seasonId = forcedSeason in SEASONS_CATALOG ? forcedSeason : seasonId;
            solarTerm = findSolarTermById(PREVIEW_SEASON_SOLAR_TERM[seasonId]);
            isSolarTermDay = false;
            festival = null;
        }
        else if (cfg.previewOverride.startsWith("solar-term:")) {
            const forcedTermId = cfg.previewOverride.slice("solar-term:".length);
            const foundTerm = SOLAR_TERMS.find((item) => item.id === forcedTermId);
            if (foundTerm) {
                solarTerm = foundTerm;
                seasonId =
                    hemisphere === "south"
                        ? flipSeasonForSouthernHemisphere(foundTerm.seasonNorth)
                        : foundTerm.seasonNorth;
                isSolarTermDay = true;
                festival = null;
            }
        }
        else if (cfg.previewOverride.startsWith("festival:")) {
            const forcedFestivalId = cfg.previewOverride.slice("festival:".length);
            const forcedFestival = FESTIVALS_CATALOG[forcedFestivalId] ?? null;
            if (forcedFestival) {
                festival = forcedFestival;
                const base = PREVIEW_FESTIVAL_BASE_SEASON[forcedFestivalId];
                // Preview must mirror live southern-hemisphere flipping: the festival's base
                // season is a northern-hemisphere season, while the representative solar term
                // id stays as-is (matching a `solar-term:<id>` preview in the south).
                seasonId = hemisphere === "south"
                    ? flipSeasonForSouthernHemisphere(base.season)
                    : base.season;
                solarTerm = findSolarTermById(base.solarTermId);
                isSolarTermDay = false;
            }
        }
    }
    else {
        festival = resolveFestivalForDate({
            localDate,
            lunarDate,
            solarTermId: solarTerm.id,
            isSolarTermDay,
            scope: cfg.festivalScope,
        });
    }
    const season = SEASONS_CATALOG[seasonId];
    const active = cfg.enabled;
    if (festival) {
        return {
            enabled: cfg.enabled,
            active,
            isPreview,
            timeZone: localDate.timeZone,
            hemisphere,
            localDate,
            lunarDate,
            season,
            solarTerm,
            isSolarTermDay,
            festival,
            accentHex: festival.accentHex,
            secondaryHex: festival.secondaryHex,
            particleKind: festival.particleKind,
            accumulationKind: season.accumulationKind,
            propKind: festival.propKind,
            propNameZh: festival.propNameZh,
            propNameEn: festival.propNameEn,
            propHintZh: festival.propHintZh,
            propHintEn: festival.propHintEn,
            petAccessory: festival.petAccessory,
            badgeZh: festival.badgeZh,
            badgeEn: festival.badgeEn,
            greetingZh: festival.greetingZh,
            greetingEn: festival.greetingEn,
            clickMessagesZh: festival.clickSurprisesZh,
            petMessagesZh: festival.petInteractionsZh,
        };
    }
    return {
        enabled: cfg.enabled,
        active,
        isPreview,
        timeZone: localDate.timeZone,
        hemisphere,
        localDate,
        lunarDate,
        season,
        solarTerm,
        isSolarTermDay,
        festival: null,
        accentHex: season.accentHex,
        secondaryHex: season.accentHex,
        particleKind: season.particleKind,
        accumulationKind: season.accumulationKind,
        propKind: season.propKind,
        propNameZh: season.propNameZh,
        propNameEn: season.propNameEn,
        propHintZh: `${season.propNameZh} · 点击互动`,
        propHintEn: `${season.propNameEn} · Tap to interact`,
        petAccessory: season.petAccessory,
        badgeZh: `${season.nameZh} · ${solarTerm.nameZh}`,
        badgeEn: `${season.nameEn} · ${solarTerm.nameEn}`,
        greetingZh: solarTerm.poeticZh,
        greetingEn: solarTerm.poeticEn,
        clickMessagesZh: season.clickMessagesZh,
        petMessagesZh: season.petMessagesZh,
    };
}
