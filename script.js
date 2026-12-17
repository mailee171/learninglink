// ===== 알림 메시지 =====
const toastEl = document.getElementById('toast');
let toastTimer;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// ===== 히어로: 말풍선을 누르면 숫자가 오르고 이모지가 떠오름 =====
document.querySelectorAll('.say').forEach(bubble => {
  let count = 0;
  const countEl = bubble.querySelector('b');
  const art = bubble.closest('.hero-art');

  bubble.addEventListener('click', () => {
    count++;
    countEl.textContent = count;

    const pop = document.createElement('span');
    pop.className = 'pop';
    pop.textContent = bubble.dataset.emoji;
    const artBox = art.getBoundingClientRect();
    const box = bubble.getBoundingClientRect();
    pop.style.left = box.left - artBox.left + box.width / 2 + 'px';
    pop.style.top = box.top - artBox.top - 10 + 'px';
    pop.style.setProperty('--dx', Math.round(Math.random() * 60 - 30) + 'px');
    art.append(pop);
    setTimeout(() => pop.remove(), 1200); // 애니메이션을 끈 환경에서도 사라지도록 시간으로 제거
  });
});

// ===== 체험하기: 반응 버튼 =====
const countEls = {
  good: document.getElementById('cGood'),
  what: document.getElementById('cWhat'),
  slow: document.getElementById('cSlow'),
};
const counts = { good: 0, what: 0, slow: 0 };

document.querySelectorAll('.react').forEach(button => {
  button.addEventListener('click', () => {
    const key = button.dataset.key;
    counts[key]++;
    const el = countEls[key];
    el.textContent = counts[key];
    el.classList.remove('bump');
    void el.offsetWidth; // 애니메이션 다시 실행
    el.classList.add('bump');
  });
});

// ===== 체험하기: 익명 질문 게시판 =====
const qList = document.getElementById('qList');
let questions = [
  { id: 1, text: '스택은 실제로 어디에 쓰이나요?', likes: 5, liked: false },
  { id: 2, text: '큐와 덱의 차이가 헷갈려요', likes: 3, liked: false },
];
let nextId = 3;

function renderQuestions(newId) {
  qList.innerHTML = '';
  [...questions]
    .sort((a, b) => b.likes - a.likes || b.id - a.id)
    .forEach(q => {
      const li = document.createElement('li');
      if (q.id === newId) li.classList.add('new');

      const text = document.createElement('span');
      text.className = 'q-text';
      text.textContent = q.text; // 입력값은 textContent로만 넣어 안전하게 표시

      const like = document.createElement('button');
      like.className = 'like' + (q.liked ? ' on' : '');
      like.type = 'button';
      like.textContent = '🙋 ' + q.likes;
      like.setAttribute('aria-label', '공감 ' + q.likes + '개');
      like.addEventListener('click', () => {
        q.liked = !q.liked;
        q.likes += q.liked ? 1 : -1;
        renderQuestions();
      });

      li.append(text, like);
      qList.append(li);
    });
}

document.getElementById('askForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.getElementById('askInput');
  const text = input.value.trim();
  if (!text) {
    showToast('질문을 입력해 주세요.');
    input.focus();
    return;
  }
  const id = nextId++;
  questions.push({ id, text, likes: 0, liked: false });
  input.value = '';
  renderQuestions(id);
  showToast('익명으로 질문을 보냈어요.');
});

renderQuestions();

// ===== 시작하기: 수업방 만들기 / 입장 =====
document.getElementById('makeRoom').addEventListener('click', () => {
  location.href = 'teacher.html';
});

document.getElementById('joinForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.getElementById('joinCode');
  const code = input.value.trim().toUpperCase();
  if (!/^LK-\d{4}$/.test(code)) {
    showToast('입장 코드는 LK-0000 형식이에요.');
    input.focus();
    return;
  }
  location.href = 'student.html?code=' + encodeURIComponent(code);
});
