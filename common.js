// 러닝링크 강사/학생 화면 공통 코드
const LL = (() => {
  const cfg = window.LL_CONFIG || {};
  const configured = Boolean(cfg.url && cfg.anonKey && !cfg.url.startsWith('YOUR-') && !cfg.anonKey.startsWith('YOUR-'));
  const db = configured && window.supabase ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;

  const REACTIONS = [
    { kind: 'good', emoji: '👍', label: '이해했어요' },
    { kind: 'what', emoji: '❓', label: '모르겠어요' },
    { kind: 'slow', emoji: '🐢', label: '천천히 해주세요' },
  ];

  const QUIZ_PRESETS = {
    scale: ['잘 이해했어요', '조금 헷갈려요', '잘 모르겠어요'],
    ox: ['O', 'X'],
  };

  const $ = sel => document.querySelector(sel);

  // 화면 전환: 같은 data-view 묶음 중 하나만 보이기
  function show(id) {
    document.querySelectorAll('[data-view]').forEach(v => { v.hidden = v.id !== id; });
  }

  // 요소 만들기 (텍스트는 항상 textContent 로 넣어 HTML 주입을 막음)
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    children.flat().forEach(c => node.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return node;
  }

  let toastTimer;
  function toast(message) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // Supabase 오류를 사람이 읽을 문장으로
  function errText(error) {
    if (!error) return '알 수 없는 오류가 생겼어요.';
    const msg = error.message || String(error);
    if (/duplicate key/i.test(msg)) return '이미 응답했어요.';
    if (/row-level security/i.test(msg)) return '지금은 보낼 수 없어요. 수업이 끝났을 수 있어요.';
    if (/Failed to fetch|NetworkError/i.test(msg)) return '인터넷 연결을 확인해 주세요.';
    return msg;
  }

  // 1000줄 제한을 넘는 표를 끝까지 가져오기
  async function fetchAll(makeQuery, pageSize = 1000) {
    const rows = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await makeQuery().range(from, from + pageSize - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < pageSize) return rows;
    }
  }

  // 수업방 하나의 표 변경을 실시간으로 듣기. 변경이 몰리면 한 번만 다시 읽음
  function subscribeRoom(roomId, tables, onChange, onStatus) {
    let timer;
    const fire = () => { clearTimeout(timer); timer = setTimeout(onChange, 200); };
    let ch = db.channel('room-' + roomId + '-' + Math.random().toString(36).slice(2, 8));
    tables.forEach(table => {
      const filter = table === 'rooms' ? `id=eq.${roomId}` : `room_id=eq.${roomId}`;
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter }, fire);
    });
    ch.subscribe(status => onStatus && onStatus(status === 'SUBSCRIBED'));
    return ch;
  }

  function setLive(on) {
    const badge = $('#liveBadge');
    if (!badge) return;
    badge.classList.toggle('on', on);
    badge.textContent = on ? '● 실시간 연결됨' : '○ 연결 중…';
  }

  function fmtTime(iso) {
    return new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  }

  return { db, configured, REACTIONS, QUIZ_PRESETS, $, show, el, toast, errText, fetchAll, subscribeRoom, setLive, fmtTime };
})();
