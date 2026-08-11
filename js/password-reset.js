const firebaseConfig = {
  apiKey: "AIzaSyALoHT8xxViQTT1C18a-_6agkyR9XeMCMc",
  authDomain: "smartcampus-dbit.firebaseapp.com",
  projectId: "smartcampus-dbit",
  storageBucket: "smartcampus-dbit.firebasestorage.app",
  messagingSenderId: "6366353979",
  appId: "1:6366353979:web:2091fcb2cb478774bcda1e",
  measurementId: "G-K5DVBYWQRS"
};
let auth;
try { firebase.initializeApp(firebaseConfig); auth = firebase.auth(); }
catch(e) { console.error('Firebase init failed:', e); }

function showState(id) {
  ['requestState','sentState','confirmState','invalidState','doneState'].forEach(s => {
    document.getElementById(s).style.display = (s === id) ? 'block' : 'none';
  });
}
function showMsg(id, text) { const el = document.getElementById(id); el.textContent = text; el.classList.add('show'); }
function hideMsg(id) { document.getElementById(id).classList.remove('show'); }
function friendlyAuthError(err){
  switch(err.code){
    case 'auth/user-not-found': return 'No Kapkabai Farm account found with that email.';
    case 'auth/invalid-email': return "That email address doesn't look right.";
    case 'auth/too-many-requests': return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/expired-action-code': return 'This link has expired.';
    case 'auth/invalid-action-code': return 'This link is invalid or has already been used.';
    case 'auth/weak-password': return 'Password is too weak — use at least 8 characters.';
    default: return err.message || 'Something went wrong. Please try again.';
  }
}
function isStrongPassword(v){ return v.length>=8 && /[A-Z]/.test(v) && /[0-9]/.test(v) && /[^A-Za-z0-9]/.test(v); }
function updateStrength(){
  const v = document.getElementById('newPassword').value;
  let score = 0;
  if(v.length>=8) score++;
  if(/[A-Z]/.test(v)) score++;
  if(/[0-9]/.test(v)) score++;
  if(/[^A-Za-z0-9]/.test(v)) score++;
  const pct=[0,25,50,75,100][score];
  const colors=['#e2e3db','#dc2626','#f59e0b','#f59e0b','#16a34a'];
  const fill=document.getElementById('strengthFill'), hint=document.getElementById('strengthHint');
  fill.style.width=pct+'%'; fill.style.background=colors[score];
  hint.textContent = score>=4 ? 'Strong password ✓' : 'Use 8+ characters with an uppercase letter, a number, and a symbol.';
  hint.style.color = score>=4 ? '#16a34a' : '';
}

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode');
const oobCode = params.get('oobCode');

if (mode === 'resetPassword' && oobCode) {
  // Arrived here from the emailed reset link
  showState('confirmState');
  auth.verifyPasswordResetCode(oobCode).then(email => {
    document.getElementById('confirmEmail').textContent = email;
    document.getElementById('confirmForm').dataset.email = email;
  }).catch(err => {
    console.warn('Invalid/expired reset code:', err);
    showState('invalidState');
  });
} else {
  showState('requestState');
  const prefill = params.get('email');
  if (prefill) document.getElementById('resetEmail').value = prefill;
}

document.getElementById('requestForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg('requestMsg');
  const emailEl = document.getElementById('resetEmail');
  const email = emailEl.value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    emailEl.parentElement.classList.add('field-error');
    showMsg('requestMsg', 'Enter a valid email address.');
    return;
  }
  if (!auth) { showMsg('requestMsg', 'Connection error. Please refresh and try again.'); return; }
  const btn = document.getElementById('requestBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="material-symbols-outlined spin" style="font-size:19px">progress_activity</span> Sending…';
  try {
    await auth.sendPasswordResetEmail(email, { url: window.location.origin + window.location.pathname.replace('password-reset.html','') + 'join.html' });
    document.getElementById('sentEmail').textContent = email;
    showState('sentState');
  } catch(err) {
    console.error(err);
    showMsg('requestMsg', friendlyAuthError(err));
    btn.disabled = false;
    btn.innerHTML = '<span class="material-symbols-outlined" style="font-size:19px">forward_to_inbox</span> Send Reset Link';
  }
});

document.getElementById('confirmForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg('confirmMsg');
  const pw = document.getElementById('newPassword').value;
  const pwConfirm = document.getElementById('newPasswordConfirm').value;
  if (!isStrongPassword(pw)) {
    showMsg('confirmMsg', 'Password must be at least 8 characters and include an uppercase letter, a number, and a symbol.');
    return;
  }
  if (pw !== pwConfirm) {
    showMsg('confirmMsg', 'Passwords do not match.');
    return;
  }
  const btn = document.getElementById('confirmBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="material-symbols-outlined spin" style="font-size:19px">progress_activity</span> Updating…';
  try {
    await auth.confirmPasswordReset(oobCode, pw);
    showState('doneState');
  } catch(err) {
    console.error(err);
    showMsg('confirmMsg', friendlyAuthError(err));
    btn.disabled = false;
    btn.innerHTML = '<span class="material-symbols-outlined" style="font-size:19px">lock_reset</span> Set New Password';
  }
});
