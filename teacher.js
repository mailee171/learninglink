// 러닝링크 강사 화면
(() => {
  const { db, $, el, show, toast, errText, REACTIONS, QUIZ_PRESETS } = LL;
  const STORE = 'll-teacher-room';
  const RECENT_MS = 3 * 60 * 1000;

  let room = null;      // { room_id, code, teacher_token, title }
  let roomRow = null;   // rooms 표의 최신 값
  let channel = null;

  if (!LL.configured || !db) { show('setupView'); return; }

  // ---------- 시작 ----------
  try { room = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { room = null; }
  if (room) openDashboard(); else show('createView');

  $('#createForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.submitter; btn.disabled = true;
    const { data, error } = await db.rpc('create_room', { p_title: $('#titleInput').value });
    btn.disabled = false;
    if (error) return toast(errText(error));
    room = { ...data, title: $('#titleInput').value.trim() };
    localStorage.setItem(STORE, JSON.stringify(room));
    openDashboard();
    toast('수업방이 열렸어요. 입장 코드를 학생에게 알려 주세요.');
  });

  async function openDashboard() {
    show('dashView');
    $('#roomCodeBig').textContent = room.code;
    await refresh();
    if (!roomRow) {           // 지워졌거나 다른 프로젝트의 방
      localStorage.removeItem(STORE); room = null; show('createView'); return;
    }
    channel = LL.subscribeRoom(room.room_id,
      ['rooms', 'participants', 'reactions', 'questions', 'question_likes', 'quizzes', 'quiz_answers'],
      refresh, LL.setLive);
    setInterval(renderReactions, 10000); // 최근 3분 창을 계속 밀어 줌
  }

  // ---------- 데이터 읽기 ----------
  let cache = { participants: [], questions: [], likes: [], quiz: null, answers: [], counts: {}, recent: {} };

  async function refresh() {
    const rid = room.room_id;
    const since = new Date(Date.now() - RECENT_MS).toISOString();
    try {
      const [roomRes, parts, qs, likes, quizRes] = await Promise.all([
        db.from('rooms').select('*').eq('id', rid).maybeSingle(),
        LL.fetchAll(() => db.from('participants').select('id,name,created_at').eq('room_id', rid).order('created_at')),
        LL.fetchAll(() => db.from('questions').select('*').eq('room_id', rid).order('created_at')),
        LL.fetchAll(() => db.from('question_likes').select('question_id').eq('room_id', rid)),
        db.from('quizzes').select('*').eq('room_id', rid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      roomRow = roomRes.data;
      if (!roomRow) return;
      const countQ = (kind, after) => {
        let q = db.from('reactions').select('id', { count: 'exact', head: true }).eq('room_id', rid).eq('kind', kind);
        if (after) q = q.gte('created_at', after);
        return q.then(r => r.count || 0);
      };
      const nums = await Promise.all(REACTIONS.flatMap(r => [countQ(r.kind), countQ(r.kind, since)]));
      const quiz = quizRes.data;
      const answers = quiz ? await LL.fetchAll(() => db.from('quiz_answers').select('answer').eq('quiz_id', quiz.id)) : [];
      cache = {
        participants: parts, questions: qs, likes, quiz, answers,
        counts: Object.fromEntries(REACTIONS.map((r, i) => [r.kind, nums[i * 2]])),
        recent: Object.fromEntries(REACTIONS.map((r, i) => [r.kind, nums[i * 2 + 1]])),
      };
      render();
    } catch (err) {
      toast(errText(err));
    }
  }

  // ---------- 그리기 ----------
  function render() {
    const ended = Boolean(roomRow.ended_at);
    $('#roomTitle').textContent = roomRow.title;
    $('#roomMeta').textContent = ended
      ? `${LL.fmtTime(roomRow.ended_at)}에 끝난 수업이에요.`
      : `${LL.fmtTime(roomRow.created_at)}에 시작 · 학생에게 코드를 알려 주세요`;
    $('#endRoom').hidden = ended;
    $('#newRoom').hidden = !ended;
    $('#copyLink').hidden = ended;
    $('#quizForm').hidden = ended;
    renderReactions();
    renderQuiz();
    renderQuestions();
    renderStudents();
  }

  function bars(container, rows) {
    const max = Math.max(1, ...rows.map(r => r.value));
    container.replaceChildren(...rows.map(r => el('div', { class: 'bar-row' },
      el('span', { text: r.label }),
      el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', style: `width:${(r.value / max) * 100}%` })),
      el('span', { class: 'bar-num', text: r.suffix ?? r.value }),
    )));
  }

  function renderReactions() {
    bars($('#reactionBars'), REACTIONS.map(r => ({ label: `${r.emoji} ${r.label}`, value: cache.recent[r.kind] || 0 })));
    $('#reactionTotal').textContent = '수업 전체: ' +
      REACTIONS.map(r => `${r.emoji} ${cache.counts[r.kind] || 0}`).join('  ');
  }

  function renderQuiz() {
    const box = $('#quizResult');
    const quiz = cache.quiz;
    $('#closeQuiz').hidden = !quiz || quiz.closed;
    if (!quiz) { box.replaceChildren(el('p', { class: 'empty', text: '아직 보낸 퀴즈가 없어요.' })); return; }
    const total = cache.answers.length;
    const rows = quiz.options.map(opt => {
      const n = cache.answers.filter(a => a.answer === opt).length;
      return { label: opt, value: n, suffix: `${n} (${total ? Math.round((n / total) * 100) : 0}%)` };
    });
    const wrap = el('div', {},
      el('span', { class: 'quiz-status' + (quiz.closed ? ' closed' : ''), text: quiz.closed ? '마감됨' : '응답 받는 중' }),
      el('p', { class: 'quiz-prompt', text: quiz.prompt }),
      el('div', { class: 'bars' }),
      el('p', { class: 'muted', text: `응답 ${total}명 / 참여 ${cache.participants.length}명` }),
    );
    bars(wrap.querySelector('.bars'), rows);
    box.replaceChildren(wrap);
  }

  function renderQuestions() {
    const likeCount = {};
    cache.likes.forEach(l => { likeCount[l.question_id] = (likeCount[l.question_id] || 0) + 1; });
    const list = [...cache.questions].sort((a, b) =>
      (a.answered - b.answered) || ((likeCount[b.id] || 0) - (likeCount[a.id] || 0)) || a.created_at.localeCompare(b.created_at));
    const ul = $('#questionList');
    if (!list.length) { ul.replaceChildren(el('li', { class: 'empty', text: '아직 질문이 없어요.' })); return; }
    ul.replaceChildren(...list.map(q => el('li', { class: 'q-item' + (q.answered ? ' answered' : '') },
      el('button', { class: 'like-btn', disabled: true, text: `🙋 ${likeCount[q.id] || 0}` }),
      el('div', { class: 'q-body', text: q.body }, el('small', { text: LL.fmtTime(q.created_at) })),
      roomRow.ended_at ? '' : el('button', {
        class: 'mini-btn', text: q.answered ? '되돌리기' : '답변 완료',
        onclick: async () => {
          const { error } = await db.rpc('set_answered', { p_room: room.room_id, p_token: room.teacher_token, p_question: q.id, p_answered: !q.answered });
          if (error) toast(errText(error));
        },
      }),
    )));
  }

  function renderStudents() {
    $('#studentCount').textContent = `${cache.participants.length}명`;
    const chips = $('#studentChips');
    if (!cache.participants.length) { chips.replaceChildren(el('p', { class: 'empty', text: '학생이 들어오면 여기에 이름이 보여요.' })); return; }
    chips.replaceChildren(...cache.participants.map(p => el('span', { class: 'chip', text: p.name })));
  }

  // ---------- 퀴즈 ----------
  $('#quizKind').addEventListener('change', () => {
    const kind = $('#quizKind').value;
    $('#optionsField').hidden = kind !== 'choice';
    $('#quizPrompt').placeholder = kind === 'scale' ? '예: 지금까지 내용 이해됐나요?'
      : kind === 'ox' ? '예: 리스트는 순서가 있다.' : '예: 반복문이 아닌 것은?';
  });

  $('#quizForm').addEventListener('submit', async e => {
    e.preventDefault();
    const kind = $('#quizKind').value;
    let options = QUIZ_PRESETS[kind];
    if (kind === 'choice') {
      options = [...new Set($('#quizOptions').value.split(',').map(s => s.trim()).filter(Boolean))].map(s => s.slice(0, 40));
      if (options.length < 2 || options.length > 6) return toast('보기는 2개에서 6개까지 넣어 주세요.');
    }
    const btn = e.submitter; btn.disabled = true;
    const { error } = await db.rpc('start_quiz', {
      p_room: room.room_id, p_token: room.teacher_token, p_kind: kind, p_prompt: $('#quizPrompt').value, p_options: options,
    });
    btn.disabled = false;
    if (error) return toast(errText(error));
    $('#quizPrompt').value = ''; $('#quizOptions').value = '';
    toast('학생 화면에 퀴즈를 보냈어요.');
  });

  $('#closeQuiz').addEventListener('click', async () => {
    const { error } = await db.rpc('close_quiz', { p_room: room.room_id, p_token: room.teacher_token });
    if (error) toast(errText(error));
  });

  // ---------- 상단 버튼 ----------
  $('#copyLink').addEventListener('click', async () => {
    const url = new URL('student.html?code=' + encodeURIComponent(room.code), location.href).href;
    try { await navigator.clipboard.writeText(url); toast('학생 입장 링크를 복사했어요.'); }
    catch { prompt('이 링크를 학생에게 보내 주세요.', url); }
  });

  $('#endRoom').addEventListener('click', async () => {
    if (!confirm('수업을 끝낼까요? 끝내면 학생이 더 이상 반응하거나 질문할 수 없어요.')) return;
    const { error } = await db.rpc('end_room', { p_room: room.room_id, p_token: room.teacher_token });
    if (error) return toast(errText(error));
    toast('수업을 끝냈어요. 참여 기록을 내려받을 수 있어요.');
  });

  $('#newRoom').addEventListener('click', () => {
    if (channel) db.removeChannel(channel);
    localStorage.removeItem(STORE);
    location.reload();
  });

  // ---------- 참여 기록 CSV ----------
  $('#downloadReport').addEventListener('click', async () => {
    const rid = room.room_id;
    try {
      const [parts, reacts, quizzes, answers, likes, qs] = await Promise.all([
        LL.fetchAll(() => db.from('participants').select('id,name,created_at').eq('room_id', rid).order('created_at')),
        LL.fetchAll(() => db.from('reactions').select('participant_id,kind').eq('room_id', rid)),
        LL.fetchAll(() => db.from('quizzes').select('id,prompt').eq('room_id', rid).order('created_at')),
        LL.fetchAll(() => db.from('quiz_answers').select('quiz_id,participant_id,answer').eq('room_id', rid)),
        LL.fetchAll(() => db.from('question_likes').select('question_id,participant_id').eq('room_id', rid)),
        LL.fetchAll(() => db.from('questions').select('id,body,answered,created_at').eq('room_id', rid).order('created_at')),
      ]);
      const head = ['이름', '입장 시각', ...REACTIONS.map(r => r.emoji + ' ' + r.label), '퀴즈 응답 수', '질문 공감 수',
        ...quizzes.map((q, i) => `퀴즈${i + 1}: ${q.prompt}`)];
      const rows = parts.map(p => [
        p.name, new Date(p.created_at).toLocaleString('ko-KR'),
        ...REACTIONS.map(r => reacts.filter(x => x.participant_id === p.id && x.kind === r.kind).length),
        answers.filter(a => a.participant_id === p.id).length,
        likes.filter(l => l.participant_id === p.id).length,
        ...quizzes.map(q => (answers.find(a => a.quiz_id === q.id && a.participant_id === p.id) || {}).answer || ''),
      ]);
      const qRows = qs.map(q => [q.body, likes.filter(l => l.question_id === q.id).length, q.answered ? '답변 완료' : '']);
      const csv = [head, ...rows, [], ['익명 질문 (작성자는 기록하지 않음)', '공감 수', '상태'], ...qRows]
        .map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
      const a = el('a', { href: URL.createObjectURL(blob), download: `러닝링크_${room.code}_참여기록.csv` });
      document.body.append(a); a.click(); a.remove();
    } catch (err) {
      toast(errText(err));
    }
  });
})();
