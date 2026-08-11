/* ── Firebase (same project as the rest of the farm system) ── */
const firebaseConfig = {
  apiKey: "AIzaSyALoHT8xxViQTT1C18a-_6agkyR9XeMCMc",
  authDomain: "smartcampus-dbit.firebaseapp.com",
  projectId: "smartcampus-dbit",
  storageBucket: "smartcampus-dbit.firebasestorage.app",
  messagingSenderId: "6366353979",
  appId: "1:6366353979:web:2091fcb2cb478774bcda1e",
  measurementId: "G-K5DVBYWQRS"
};
let db = null, auth = null;
try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  auth = firebase.auth();
} catch(e){ console.warn('Firebase offline mode', e); }

/* ── Menu overlay ── */
const overlay = document.getElementById('menuOverlay');
document.getElementById('menuOpen').addEventListener('click', () => {
  overlay.classList.add('open'); overlay.setAttribute('aria-hidden','false'); document.body.style.overflow = 'hidden';
});
function closeMenu(){ overlay.classList.remove('open'); overlay.setAttribute('aria-hidden','true'); document.body.style.overflow = ''; }
document.getElementById('menuClose').addEventListener('click', closeMenu);
overlay.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMenu));
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeMenu(); });

/* ── Tabs: Sign Up / Log In ── */
const tabBtns = document.querySelectorAll('#authTabs .tab-btn');
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('signupPanel').classList.toggle('active', btn.dataset.tab === 'signup');
    document.getElementById('loginPanel').classList.toggle('active', btn.dataset.tab === 'login');
  });
});

function switchToLogin(prefillEmail){
  document.querySelector('.tab-btn[data-tab="login"]').click();
  if (prefillEmail) document.getElementById('loginEmail').value = prefillEmail;
}

function showMsg(id, text){
  const el = document.getElementById(id);
  el.textContent = text;
  el.classList.add('show');
}
function hideMsg(id){ document.getElementById(id).classList.remove('show'); }

function friendlyAuthError(err){
  switch(err.code){
    case 'auth/email-already-in-use': return 'That email already has an account — try Log In instead.';
    case 'auth/invalid-email': return 'That email address doesn\'t look right.';
    case 'auth/weak-password': return 'Password is too weak — use at least 6 characters.';
    case 'auth/user-not-found': return 'No account found with that email. Try Join / Sign Up.';
    case 'auth/wrong-password': return 'Incorrect password. Try again or reset it.';
    case 'auth/invalid-credential': return 'Incorrect email or password.';
    case 'auth/too-many-requests': return 'Too many attempts. Please wait a moment and try again.';
    default: return err.message || 'Something went wrong. Please try again.';
  }
}

/* ── If already logged in, jump straight to the shop ── */
if (auth) {
  auth.onAuthStateChanged(user => {
    if (user) {
      const lede = document.querySelector('#signupPanel .lede');
      if (lede) lede.innerHTML = `You're already logged in as <b style="color:var(--forest)">${user.email}</b>. Head to the <a href="shop.html" style="color:var(--lime-dark);font-weight:700;text-decoration:underline">farm shop</a>, or sign out from there to switch accounts.`;
    }
  });
}

/* ── Validation helpers ── */
function markInvalid(el){ el.classList.add('field-error'); el.addEventListener('input', () => el.classList.remove('field-error'), {once:true}); }
function validEmail(v){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
function validPhone(v){ return /^[+]?[\d\s\-()]{9,16}$/.test(v.trim()); }
function isStrongPassword(v){ return v.length>=8 && /[A-Z]/.test(v) && /[0-9]/.test(v) && /[^A-Za-z0-9]/.test(v); }
function updatePasswordStrength(){
  const v = document.getElementById('password').value;
  const fill = document.getElementById('password-strength-fill');
  const hint = document.getElementById('password-hint');
  let score = 0;
  if(v.length>=8) score++;
  if(/[A-Z]/.test(v)) score++;
  if(/[0-9]/.test(v)) score++;
  if(/[^A-Za-z0-9]/.test(v)) score++;
  const pct=[0,25,50,75,100][score];
  const colors=['#e2e3db','#dc2626','#f59e0b','#f59e0b','#16a34a'];
  fill.style.width=pct+'%'; fill.style.background=colors[score];
  hint.textContent = score>=4 ? 'Strong password ✓' : 'Use 8+ characters with at least one uppercase letter, one number, and one symbol.';
  hint.style.color = score>=4 ? '#16a34a' : '';
}

/* ── Sign Up (creates Firebase Auth account + Firestore profile) ── */
const form = document.getElementById('joinForm');
const submitBtn = document.getElementById('submitBtn');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg('signupMsg');

  const fullName = document.getElementById('fullName');
  const email    = document.getElementById('email');
  const phone    = document.getElementById('phone');
  const password = document.getElementById('password');
  const passwordConfirm = document.getElementById('passwordConfirm');
  const location = document.getElementById('location');
  const county   = document.getElementById('county');
  const message  = document.getElementById('message');

  let ok = true;
  if (fullName.value.trim().length < 3) { markInvalid(fullName); ok = false; }
  if (!validEmail(email.value))         { markInvalid(email); ok = false; }
  if (!validPhone(phone.value))         { markInvalid(phone); ok = false; }
  if (!isStrongPassword(password.value)) { markInvalid(password); ok = false; showMsg('signupMsg', 'Password must be at least 8 characters and include an uppercase letter, a number, and a symbol.'); }
  if (passwordConfirm.value !== password.value) { markInvalid(passwordConfirm); ok = false; showMsg('signupMsg', 'Passwords do not match.'); }
  if (location.value.trim().length < 2) { markInvalid(location); ok = false; }
  if (!ok) return;

  if (!auth) { showMsg('signupMsg', 'Connection error. Please refresh and try again.'); return; }

  const interests = [...form.querySelectorAll('input[name="interests"]:checked')].map(c => c.value);
  const emailVal = email.value.trim().toLowerCase();
  const profile = {
    fullName: fullName.value.trim(),
    email: emailVal,
    phone: phone.value.trim(),
    location: location.value.trim(),
    county: county.value || '',
    role: 'Customer',
    interests,
    message: message.value.trim(),
    joinedAt: new Date().toISOString(),
    source: 'kapkabai-landing',
    status: 'pending',
    disabled: false
  };

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px">progress_activity</span> Creating your account…';

  try {
    const cred = await auth.createUserWithEmailAndPassword(emailVal, password.value);
    profile.uid = cred.user.uid;

    /* Profile lives in Firestore, keyed by uid, so shop.html/dashboard can fetch it after login */
    await db.collection('members').doc(cred.user.uid).set(profile);

    /* Local cache for instant UI use across pages */
    localStorage.setItem('activeKapkabaiUser', JSON.stringify(profile));

    document.getElementById('formWrap').style.display = 'none';
    document.getElementById('successTitle').textContent = `Karibu, ${profile.fullName.split(' ')[0]}!`;
    document.getElementById('successPanel').classList.add('show');
    window.scrollTo({top:0, behavior:'smooth'});
  } catch(err) {
    console.error(err);
    showMsg('signupMsg', friendlyAuthError(err));
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px">how_to_reg</span> Submit &amp; Join the Farm';
  }
});

/* ── Log In (existing members) ── */
const loginForm = document.getElementById('loginForm');
const loginBtn  = document.getElementById('loginBtn');

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg('loginMsg');

  const emailEl = document.getElementById('loginEmail');
  const passEl  = document.getElementById('loginPassword');

  let ok = true;
  if (!validEmail(emailEl.value)) { markInvalid(emailEl); ok = false; }
  if (!passEl.value)              { markInvalid(passEl); ok = false; }
  if (!ok) return;

  if (!auth) { showMsg('loginMsg', 'Connection error. Please refresh and try again.'); return; }

  loginBtn.disabled = true;
  loginBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px">progress_activity</span> Logging in…';

  try {
    const cred = await auth.signInWithEmailAndPassword(emailEl.value.trim().toLowerCase(), passEl.value);
    const doc = await db.collection('members').doc(cred.user.uid).get();
    const profile = doc.exists ? doc.data() : { uid: cred.user.uid, email: cred.user.email, fullName: cred.user.email };
    profile.uid = cred.user.uid;
    localStorage.setItem('activeKapkabaiUser', JSON.stringify(profile));
    window.location.href = 'shop.html';
  } catch(err) {
    console.error(err);
    showMsg('loginMsg', friendlyAuthError(err));
    loginBtn.disabled = false;
    loginBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px">login</span> Log In';
  }
});

/* ── Forgot password → dedicated reset page ── */
document.getElementById('forgotLink').addEventListener('click', (e) => {
  e.preventDefault();
  const emailEl = document.getElementById('loginEmail');
  const email = emailEl.value.trim().toLowerCase();
  window.location.href = 'password-reset.html' + (email ? ('?email=' + encodeURIComponent(email)) : '');
});
