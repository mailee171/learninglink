// 러닝링크 학생 화면
(() => {
  const { db, $, el, show, toast, errText, REACTIONS } = LL;
  const STORE = 'll-student-seat';
  const COOLDOWN_MS = 3000;

  let seat = null;     // { room_id, participant_id, name, title, code }
  let roomRow = null;
  let channel = null;
  let myAnswers = {};  // quiz_id -> answer
  let myLikes = new Set();

  if (!LL.configured || !db) { show('setupView'); return; }

  const params = new URLSearchParams(location.search);
  const codeFromUrl = (params.get('code') || '').toUpperCase();
  try { seat = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { seat = null; }
  if (seat && codeFromUrl && seat.code !== codeFromUrl) seat = null; // 다른 방 링크로 왔으면 새로 입장

  if (seat) enterClass();
  else {
    $('#codeInput').value = codeFromUrl;
    $('#nameInput').value = localStorage.getItem('ll-student-name') || '';
    show('joinView');
    (codeFromUrl ? $('#nameInput') : $('#codeInput')).focus();
  }

  // ---------- 입장 ----------
  $('#joinForm').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('#codeInput').value.trim().toUpperCase();
    if (!/^LK-\d{4}$/.test(code)) { toast('입장 코드는 LK-0000 형식이에요.'); return $('#codeInput').focus(); }
    const btn = e.submitter; btn.disabled = true;
    const { data, error } = await db.rpc('join_room', { p_code: code, p_name: $('#nameInput').value });
    btn.disabled = false;
    if (error) return toast(errText(error));
    seat = { ...data, name: $('#nameInput').value.trim() };
    localStorage.setItem(STORE, JSON.stringify(seat));
    localStorage.setItem('ll-student-name', seat.name);
    history.replaceState(null, '', '?code=' + encodeURIComponent(seat.code));
    enterClass();
  });

  async function enterClass() {
    $('#helloText').textContent = `${seat.name}님, 반가워요!`;
    $('#classMeta').textContent = `입장 코드 ${seat.code}`;
    // 내가 이미 한 응답과 공감 불러오기 (새로고침해도 유지)
    const [ans, lk] = await Promise.all([
      db.from('quiz_answers').select('quiz_id,answer').eq('participant_id', seat.participant_id),
      db.from('question_likes').select('question_id').eq('participant_id', seat.participant_id),
    ]);
    (ans.data || []).forEach(a => { myAnswers[a.quiz_id] = a.answer; });
    myLikes = new Set((lk.data || []).map(l => l.question_id));
    await refresh();
    if (!roomRow) return leave();
    channel = LL.subscribeRoom(seat.room_id, ['rooms', 'quizzes', 'questions', 'question_likes'], refresh, LL.setLive);
  }

  // ---------- 데이터 ----------
  let questions = [], likes = [], quiz = null;

  async function refresh() {
    const rid = seat.room_id;
    try {
      const roomRes = await db.from('rooms').select('*').eq('id', rid).maybeSingle();
      roomRow = roomRes.data;
      if (!roomRow) return;
      if (roomRow.ended_at) { show('endedView'); LL.setLive(false); return; }
      show('classView');
      $('#classTitle').textContent = roomRow.title;
      const [qs, lk, qz] = await Promise.all([
        LL.fetchAll(() => db.from('questions').select('*').eq('room_id', rid).order('created_at')),
        LL.fetchAll(() => db.from('question_likes').select('question_id').eq('room_id', rid)),
        roomRow.active_quiz_id
          ? db.from('quizzes').select('*').eq('id', roomRow.active_quiz_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      questions = qs; likes = lk; quiz = qz.data && !qz.data.closed ? qz.data : null;
      renderQuiz();
      renderQuestions();
    } catch (err) {
      toast(errText(err));
    }
  }

  // ---------- 반응 버튼 ----------
  $('#reactGrid').replaceChildren(...REACTIONS.map(r => el('button', {
    class: 'react-btn', type: 'button',
    onclick: async ev => {
      const buttons = document.querySelectorAll('.react-btn');
      buttons.forEach(b => { b.disabled = true; });
      setTimeout(() => buttons.forEach(b => { b.disabled = false; }), COOLDOWN_MS);
      const { error } = await db.from('reactions').insert({ room_id: seat.room_id, participant_id: seat.participant_id, kind: r.kind });
      if (error) return toast(errText(error));
      toast(`${r.emoji} 선생님께 전달했어요!`);
      ev.currentTarget?.blur();
    },
  }, el('span', { text: r.emoji }), r.label)));

  // ---------- 퀴즈 ----------
  function renderQuiz() {
    $('#quizCard').hidden = !quiz;
    if (!quiz) return;
    const mine = myAnswers[quiz.id];
    $('#quizPrompt').textContent = quiz.prompt;
    $('#quizNote').textContent = mine ? '응답했어요. 선생님 화면에 반영됐어요.' : '하나를 골라 주세요. 한 번만 낼 수 있어요.';
    $('#answerGrid').replaceChildren(...quiz.options.map(opt => el('button', {
      class: 'answer-btn' + (mine === opt ? ' picked' : ''), type: 'button', disabled: Boolean(mine), text: opt,
      onclick: async () => {
        myAnswers[quiz.id] = opt; renderQuiz();
        const { error } = await db.from('quiz_answers').insert({ quiz_id: quiz.id, participant_id: seat.participant_id, room_id: seat.room_id, answer: opt });
        if (error && !/duplicate key/i.test(error.message)) { delete myAnswers[quiz.id]; renderQuiz(); toast(errText(error)); }
      },
    })));
  }

  // ---------- 익명 질문 ----------
  $('#askForm').addEventListener('submit', async e => {
    e.preventDefault();
    const body = $('#askInput').value.trim();
    if (!body) return;
    const btn = e.submitter; btn.disabled = true;
    const { error } = await db.from('questions').insert({ room_id: seat.room_id, body });
    setTimeout(() => { btn.disabled = false; }, COOLDOWN_MS);
    if (error) return toast(errText(error));
    $('#askInput').value = '';
    toast('익명으로 질문을 보냈어요.');
  });

  function renderQuestions() {
    const count = {};
    likes.forEach(l => { count[l.question_id] = (count[l.question_id] || 0) + 1; });
    const list = [...questions].sort((a, b) =>
      (a.answered - b.answered) || ((count[b.id] || 0) - (count[a.id] || 0)) || a.created_at.localeCompare(b.created_at));
    const ul = $('#questionList');
    if (!list.length) { ul.replaceChildren(el('li', { class: 'empty', text: '첫 질문을 남겨 보세요!' })); return; }
    ul.replaceChildren(...list.map(q => {
      const liked = myLikes.has(q.id);
      return el('li', { class: 'q-item' + (q.answered ? ' answered' : '') },
        el('button', {
          class: 'like-btn' + (liked ? ' liked' : ''), type: 'button', disabled: liked || q.answered,
          'aria-label': '공감하기', text: `🙋 ${count[q.id] || 0}`,
          onclick: async () => {
            myLikes.add(q.id);
            const { error } = await db.from('question_likes').insert({ question_id: q.id, participant_id: seat.participant_id, room_id: seat.room_id });
            if (error && !/duplicate key/i.test(error.message)) { myLikes.delete(q.id); toast(errText(error)); }
            renderQuestions();
          },
        }),
        el('div', { class: 'q-body', text: q.body }, el('small', { text: q.answered ? '선생님이 답변했어요' : LL.fmtTime(q.created_at) })),
      );
    }));
  }

  // ---------- 나가기 ----------
  function leave() {
    if (channel) db.removeChannel(channel);
    localStorage.removeItem(STORE);
    location.href = 'student.html';
  }
  $('#leaveBtn').addEventListener('click', leave);
  $('#endedLeave').addEventListener('click', leave);
})();
