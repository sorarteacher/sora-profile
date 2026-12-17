{
// 분류 이름이 아래와 같으면 특별한 모양으로 보여요. 나머지 분류는 '활동' 칸에 자동으로 생겨요.
const BOOK = "출간", BLURB = "추천사", AWARD = "표창";
const TABS = { basic: "기본정보", career: "경력", lectures: "강의" };
const LOCAL = { basic: "data/basic.csv", career: "data/career.csv", lectures: "data/lectures.csv" };

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const split = s => String(s || "").split(/\s*(?:\/|·)\s*/).map(x => x.trim()).filter(Boolean);
const isHttp = u => /^https?:\/\//i.test(u);

// 따옴표·줄바꿈이 들어간 칸까지 읽는 CSV 해석기
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.trim());
  return rows
    .map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])))
    .filter(o => Object.values(o).some(v => v));
}

async function load(key) {
  const id = (window.SHEET_ID || "").trim();
  const url = id
    ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(TABS[key])}&t=${Date.now()}`
    : LOCAL[key];
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${TABS[key]} 탭을 읽지 못했어요 (${res.status})`);
  const text = await res.text();
  if (/^\s*</.test(text)) throw new Error("시트가 '링크가 있는 모든 사용자' 보기로 공유돼 있는지 확인해 주세요.");
  return parseCSV(text);
}

// 날짜 표기 정리: 2026. 1. 7. → 2026.01.07
function tidyDate(s) {
  return String(s || "").replace(/(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*[.일]?/g,
    (_, y, m, d) => `${y}.${m.padStart(2, "0")}.${d.padStart(2, "0")}`).replace(/\.\s*$/, "").trim();
}
const yearOf = s => (String(s).match(/\d{4}/) || ["기타"])[0];
const isFuture = s => {
  const m = tidyDate(s).match(/^(\d{4})\.(\d{2})\.(\d{2})/);
  if (!m) return false;
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return new Date(+m[1], +m[2] - 1, +m[3]) > today;
};
const shortDate = s => { const t = tidyDate(s); return t.length > 4 && t.startsWith(yearOf(t)) ? t.slice(5) || t : t; };

// 최신순 정렬: 시작 날짜가 최근인 것부터. 시작이 같으면 끝 연도가 최근인 것부터.
const dateKey = s => {
  const t = tidyDate(s);
  const m = t.match(/(\d{4})(?:\.(\d{2}))?(?:\.(\d{2}))?/);
  if (!m) return [0, 0];
  const years = [...t.matchAll(/\d{4}/g)].map(x => +x[0]);
  return [+m[1] * 10000 + (+(m[2] || 0)) * 100 + (+(m[3] || 0)), Math.max(...years)];
};
const newestFirst = rows => rows.sort((a, b) => {
  const [ka, ya] = dateKey(a["날짜"]), [kb, yb] = dateKey(b["날짜"]);
  return kb - ka || yb - ya;
});

function photoURL(v) {
  if (!v) return "";
  const m = v.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/);
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200`;
  return /^(https?:\/\/|[\w./-]+\.(jpe?g|png|webp|gif)$)/i.test(v) ? v : "";
}

function render(basicRows, career, lectures) {
  const B = {};
  basicRows.forEach(r => { if (r["항목"]) B[r["항목"].trim()] = r["내용"] || ""; });
  const name = B["이름"] || "이름";

  document.title = "중등미술교사 최소라";
  $("name").textContent = name;
  $("markName").textContent = name;
  $("roles").innerHTML = split(B["직함"]).map(x => `<span>${esc(x)}</span>`).join("");
  $("tagline").textContent = B["한줄소개"] || "";
  $("foot").textContent = `© ${new Date().getFullYear()} ${name}`;

  const photo = photoURL(B["사진"]);
  if (photo) {
    const img = new Image();
    img.alt = `${name} 사진`;
    img.onload = () => { $("arch").replaceChildren(img); };
    img.src = photo;
  }

  // 경력을 분류별로 묶고, 각 분류 안에서는 최신순으로 정렬
  const groups = new Map();
  career.forEach(r => {
    const k = (r["분류"] || "기타").trim();
    if (!r["내용"]) return;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  });
  groups.forEach(rows => newestFirst(rows));
  const books = groups.get(BOOK) || [], blurbs = groups.get(BLURB) || [], awards = groups.get(AWARD) || [];
  const lecs = newestFirst(lectures.filter(r => r["연수명"] || r["강의명"]));

  // 숫자 요약
  const stats = [[lecs.length, "주요 강의"], [books.length, BOOK], [awards.length, AWARD]].filter(s => s[0]);
  $("stats").innerHTML = stats.map(([n, l]) => `<li><b>${n}</b><span>${esc(l)}</span></li>`).join("");

  // 소개 · 관심 분야 · 강의 주제
  const interests = split(B["관심분야"]);
  const topics = [...new Set(lecs.map(r => (r["강의명"] || "").trim()).filter(Boolean))].slice(0, 6);
  $("intro").textContent = B["소개"] || "";
  $("interests").innerHTML = interests.map(x => `<li>${esc(x).replace(/\n/g, "<br>")}</li>`).join("");
  $("topics").innerHTML = topics.map(x => `<li>${esc(x).replace(/\n/g, "<br>")}</li>`).join("");
  $("interestBox").hidden = !interests.length;
  $("topicBox").hidden = true;
  $("about").hidden = !(B["소개"] || interests.length);

  // 강의 (연도별)
  if (lecs.length) {
    const byYear = new Map();
    lecs.forEach(r => { const y = yearOf(r["날짜"]); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(r); });
    $("lecCount").textContent = `${lecs.length}건`;
    $("years").innerHTML = [...byYear].map(([y, rows]) => `
      <div class="year"><div class="year-n">${esc(y)}</div><div>${rows.map(r => {
        const d = shortDate(r["날짜"]);
        const line = (label, v) => v ? `<p class="lec-line"><span class="lec-label">${label}</span>${esc(v)}</p>` : "";
        return `<div class="lec"><time>${isFuture(r["날짜"]) ? `<span class="soon">예정</span>` : ""}</time><div>${line("강의날짜", tidyDate(r["날짜"]))}${line("연수명", r["연수명"])}${line("강의명", r["강의명"])}${line("주관", r["주관"])}</div></div>`;
      }).join("")}</div></div>`).join("");
    $("lectures").hidden = false;
  }

  // 출간: 이미지 없이 번호 목록으로. 종이책은 교보문고로 연결, 웹 출간은 이름만.
  if (books.length) {
    $("bookTitle").textContent = BOOK;
    const LINKS = [
      ["씨마스21", "https://product.kyobobook.co.kr/detail/S000220342520", "교보문고", "미술수업의 공식", "씨마스21, 2026.06.22."],
      ["교육과학사", "https://product.kyobobook.co.kr/detail/S000201311622", "교보문고", "한 권으로 끝내는 미술수업 가이드 북", "교육과학사, 2023.02.28. 현 3쇄 완판/ 4쇄 발행"],
      ["트렌드", "https://class.changbiedu.com/creative/view/73/176", "창비교육", "미술 수행 평가 트렌드", ""],
      ["미술수업용어사전", "https://class.changbiedu.com/dictionary/2/13", "창비교육", "미술수업용어사전", ""]
    ];
    const rank = r => { const i = LINKS.findIndex(([k]) => r["내용"].includes(k)); return i < 0 ? LINKS.length : i; };
    const ordered = [...books].sort((a, b) => rank(a) - rank(b));
    $("shelf").innerHTML = ordered.map((r, i) => {
      const t = r["내용"], title = (t.split(/\s*[(（]/)[0] || t).replace(/[『』]/g, "").trim();
      const hit = LINKS.find(([k]) => title.includes(k) || t.includes(k));
      const name = hit
        ? `<a href="${hit[1]}" target="_blank" rel="noopener">${esc(hit[3] || title)} <span class="ext">${hit[2] || "교보문고"} ↗</span></a>`
        : esc(title);
      return `<li><span class="book-no">${i + 1}.</span><div><b>${name}</b>${hit && hit[4] !== undefined ? (hit[4] ? `<small>${hit[4]}</small>` : "") : `<small>${esc(tidyDate(r["날짜"]))} · ${esc(t)}</small>`}</div></li>`;
    }).join("");
    $("books").hidden = false;
  }
  if (blurbs.length) {
    $("blurbTitle").textContent = BLURB;
    const BLURB_LINKS = [["쫌 이상한 미술시간", "https://product.kyobobook.co.kr/detail/S000218858746", "교보문고"], ["호기심 미술책방", "https://product.kyobobook.co.kr/detail/S000218853861", "교보문고"]];
    $("blurbList").innerHTML = blurbs.map(r => {
      const hit = BLURB_LINKS.find(([k]) => r["내용"].includes(k));
      const text = hit ? `<span>${esc(r["내용"])} <a href="${hit[1]}" target="_blank" rel="noopener">${hit[2]} ↗</a></span>` : `<span>${esc(r["내용"])}</span>`;
      return `<li><b>${esc(tidyDate(r["날짜"]))}</b>${text}</li>`;
    }).join("");
    $("blurbs").hidden = false;
    $("books").hidden = false;
  }

  // 표창
  if (awards.length) {
    $("awardTitle").textContent = AWARD;
    $("awardList").innerHTML = awards.map(r => `<li><b>${esc(tidyDate(r["날짜"]))}</b><span>${esc(r["내용"])}</span></li>`).join("");
    $("awards").hidden = false;
  }

  // 그 밖의 분류 → 활동
  const dots = ["#f2a7bb", "#8fd0b8", "#f5cf8a", "#aebdf2", "#d3bdf2"];
  const rest = [...groups].filter(([k]) => ![BOOK, BLURB, AWARD].includes(k))
    .sort(([a], [b]) => { const rank = k => k === "학력" ? 0 : k === "경력" ? 1 : 2; return rank(a) - rank(b); });
  if (rest.length) {
    $("actGrid").innerHTML = rest.map(([k, rows], i) => `
      <div class="act" style="--dot:${dots[i % dots.length]}"><h3>${esc(k)}</h3><ul>${rows.map(r =>
        `<li><b>${esc(tidyDate(r["날짜"]))}</b><span>${esc(r["내용"])}</span></li>`).join("")}</ul></div>`).join("");
    $("acts").hidden = false;
  }

  // 섭외 문의
  $("contactNote").textContent = B["문의안내"] || "연수·강의 섭외는 아래 연락처로 문의해 주세요.";
  const mail = B["이메일"], tel = B["전화"], link = B["신청링크"], insta = (B["인스타그램"] || "").trim(), kakao = (B["카카오톡"] || "").trim(), blog = (B["블로그"] || "").trim();
  const rows = [];
  if (mail) rows.push(`<div class="contact-row"><b>이메일</b>${mail.includes("@") ? `<a href="mailto:${esc(mail)}">${esc(mail)}</a>` : `<span>${esc(mail)}</span>`}</div>`);
  if (tel) rows.push(`<div class="contact-row"><b>전화</b><span>${esc(tel)}</span></div>`);
  if (insta) { const handle = insta.replace(/^@/, ""); rows.push(`<div class="contact-row"><b>인스타그램</b><a href="https://www.instagram.com/${esc(handle)}/" target="_blank" rel="noopener">@${esc(handle)}</a></div>`); }
  if (kakao) rows.push(isHttp(kakao) ? `<div class="contact-row"><b>카카오톡</b><a href="${esc(kakao)}" target="_blank" rel="noopener">오픈채팅으로 바로 대화하기 <span class="ext">↗</span></a></div>` : `<div class="contact-row"><b>카카오톡</b><button type="button" class="copy-id" data-copy="${esc(kakao)}">${esc(kakao)} <span class="ext">아이디 복사</span></button></div>`);
  if (link && isHttp(link)) rows.push(`<a class="btn ink" href="${esc(link)}" target="_blank" rel="noopener">섭외 신청서 작성하기</a>`);
  $("contactBox").innerHTML = rows.join("");
  document.querySelectorAll(".copy-id").forEach(b => b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.innerHTML = b.dataset.copy + ' <span class="ext">복사됐어요 · 카톡에서 아이디 검색</span>'; } catch (e) {} }));
  $("contactBox").dataset.ready = "1"; // rows already set above
  if (false) $("contactBox").innerHTML = rows.join("") || `<div class="contact-row"><b>안내</b><span>섭외 문의 연락처는 준비 중이에요.</span></div>`;

  // 위쪽 메뉴
  const nav = [["books", BOOK], ["awards", AWARD], ["acts", "교육활동"], ["lectures", "강의"], ["contact", "문의"]]
    .filter(([id]) => !$(id).hidden);
  $("nav").innerHTML = nav.map(([id, l]) => `<a href="#${id}">${esc(l)}</a>`).join("");
}

// PDF 다운로드: 누르는 순간의 최신 내용 그대로 인쇄(PDF 저장)해요.
$("pdfBtn").addEventListener("click", () => window.print());

(async () => {
  try {
    const [b, c, l] = await Promise.all([load("basic"), load("career"), load("lectures")]);
    render(b, c, l);
  } catch (e) {
    $("name").textContent = "내용을 불러오지 못했어요";
    const n = $("notice");
    n.textContent = `${e.message} 잠시 뒤 새로고침해 보세요.`;
    n.hidden = false;
  }
})();
}
