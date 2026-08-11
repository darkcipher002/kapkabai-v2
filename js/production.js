        // Match the App Config details provided by admin dashboard
        const firebaseConfig = {
            apiKey: "AIzaSyALoHT8xxViQTT1C18a-_6agkyR9XeMCMc",
            authDomain: "smartcampus-dbit.firebaseapp.com",
            projectId: "smartcampus-dbit",
            storageBucket: "smartcampus-dbit.firebasestorage.app",
            messagingSenderId: "6366353979",
            appId: "1:6366353979:web:2091fcb2cb478774bcda1e",
            measurementId: "G-K5DVBYWQRS"
        };
        firebase.initializeApp(firebaseConfig);
        const db = firebase.firestore();
        const auth = firebase.auth();
        let currentWorker = null;

        // ── Auth gate: only signed-in members with role Farm Worker / Partner
        // Farmer whose account has been approved (and not disabled) by an admin
        // can log production entries. This ties every entry to a real, verified
        // identity instead of a free-typed name.
        function showGate(id) {
            ['auth-gate','login-gate','denied-gate'].forEach(g => document.getElementById(g).style.display = 'none');
            document.getElementById(id).style.display = 'flex';
        }
        function revealApp() {
            document.getElementById('auth-gate').style.display = 'none';
            document.getElementById('login-gate').style.display = 'none';
            document.getElementById('denied-gate').style.display = 'none';
            document.getElementById('app-content').classList.remove('hidden');
            document.getElementById('worker-name').value = currentWorker.fullName || currentWorker.email;
            loadFarmBlocks();
            loadEnterpriseOptions();
            loadProductsForReplenish();
        }
        function loadFarmBlocks() {
            const sel = document.getElementById('plot-selector');
            db.collection('farm_blocks').orderBy('name').onSnapshot(snap => {
                if (snap.empty) {
                    sel.innerHTML = '<option value="">No farm areas set up yet — ask an admin to add one</option>';
                    return;
                }
                sel.innerHTML = snap.docs.map(d => `<option value="${d.data().name}">${d.data().name}</option>`).join('');
            }, e => {
                console.warn('Could not load farm areas:', e);
                sel.innerHTML = '<option value="">Could not load farm areas</option>';
            });
        }
        function workerLogout() { auth.signOut().then(() => location.reload()); }

        async function attemptWorkerLogin() {
            const email = document.getElementById('login-email').value.trim();
            const pass = document.getElementById('login-password').value;
            const err = document.getElementById('login-error');
            err.classList.add('hidden');
            if (!email || !pass) { err.textContent = 'Enter your email and password.'; err.classList.remove('hidden'); return; }
            const btn = document.getElementById('login-btn');
            btn.disabled = true; btn.textContent = 'Signing in…';
            try {
                await auth.signInWithEmailAndPassword(email, pass);
            } catch (e) {
                let msg = 'Sign-in failed. Check your email and password.';
                if (e.code === 'auth/invalid-credential' || e.code === 'auth/wrong-password') msg = 'Incorrect email or password.';
                if (e.code === 'auth/user-not-found') msg = 'No account found for that email. Join first.';
                err.textContent = msg; err.classList.remove('hidden');
                btn.disabled = false; btn.textContent = 'Sign In';
            }
        }

        const EMPLOYEE_ROLES = ['Farm Worker', 'Partner Farmer'];
        auth.onAuthStateChanged(async (user) => {
            if (!user) { showGate('login-gate'); return; }
            try {
                const doc = await db.collection('members').doc(user.uid).get();
                const profile = doc.exists ? { uid: user.uid, ...doc.data() } : null;
                if (!profile || !EMPLOYEE_ROLES.includes(profile.role)) {
                    document.getElementById('denied-icon').textContent = 'block';
                    document.getElementById('denied-title').textContent = 'Not Authorized';
                    document.getElementById('denied-desc').textContent = 'This portal is for approved Kapkabai Farm workers only.';
                    showGate('denied-gate');
                    return;
                }
                if (profile.disabled === true) {
                    document.getElementById('denied-icon').textContent = 'block';
                    document.getElementById('denied-title').textContent = 'Account Disabled';
                    document.getElementById('denied-desc').textContent = 'Contact Kapkabai Farm directly if you believe this is a mistake.';
                    showGate('denied-gate');
                    return;
                }
                if (profile.status !== 'approved') {
                    document.getElementById('denied-icon').textContent = 'hourglass_top';
                    document.getElementById('denied-title').textContent = 'Awaiting Approval';
                    document.getElementById('denied-desc').textContent = "An admin hasn't approved your worker account yet. Try again once you've been notified.";
                    showGate('denied-gate');
                    return;
                }
                currentWorker = profile;
                revealApp();
            } catch (e) {
                console.error('Profile check failed:', e);
                document.getElementById('denied-icon').textContent = 'wifi_off';
                document.getElementById('denied-title').textContent = 'Connection Error';
                document.getElementById('denied-desc').textContent = 'Could not verify your account. Check your connection and try again.';
                showGate('denied-gate');
            }
        });

        // Local State Trackers
        let enterprisesList = [];
        let productsList = [];
        const formattedDate = new Date().toLocaleDateString('en-KE', { year: 'numeric', month: 'short', day: 'numeric' });
        document.getElementById('display-date').value = formattedDate;

        function loadEnterpriseOptions() {
            const sel = document.getElementById('enterprise-selector');
            db.collection('enterprises').onSnapshot(snap => {
                if (snap.empty) { sel.innerHTML = '<option value="">No enterprises set up yet — ask an admin</option>'; return; }
                enterprisesList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                sel.innerHTML = enterprisesList.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
                onEnterpriseChange();
            }, e => { console.warn('Could not load enterprises:', e); sel.innerHTML = '<option value="">Could not load enterprises</option>'; });
        }
        function loadProductsForReplenish() {
            db.collection('products').onSnapshot(snap => {
                productsList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                onEnterpriseChange();
            }, e => console.warn('Could not load products:', e));
        }
        function onEnterpriseChange() {
            const entId = document.getElementById('enterprise-selector').value;
            const repSel = document.getElementById('replenish-selector');
            const linked = productsList.filter(p => p.enterpriseId === entId);
            repSel.innerHTML = '<option value="">Don\'t update any product\'s stock</option>' + linked.map(p => `<option value="${p.id}">${p.name} (currently ${p.stockQuantity || 0} in stock)</option>`).join('');
            // Sensible default unit based on the chosen enterprise's category
            const ent = enterprisesList.find(e => e.id === entId);
            const unitSelector = document.getElementById('unit-selector');
            const unitPreview = document.getElementById('unit-preview');
            if (ent && unitSelector) {
                if (ent.category === 'DAIRY') unitSelector.value = 'Liters';
                else if (ent.category === 'CROPS') unitSelector.value = 'Bags';
                else if (ent.category === 'HORTICULTURE') unitSelector.value = 'Kilograms';
                else unitSelector.value = 'Crates';
                if (unitPreview) unitPreview.textContent = unitSelector.value.toUpperCase();
            }
        }

        document.getElementById('unit-selector').addEventListener('change', (e) => {
            document.getElementById('unit-preview').textContent = e.target.value.toUpperCase();
        });

        // Form Submission handling Firebase Commits
        document.getElementById('production-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = document.getElementById('submit-btn');
            const toast = document.getElementById('success-toast');

            // Extraction of local inputs
            const enterpriseId = document.getElementById('enterprise-selector').value;
            const commodity = document.getElementById('commodity-input').value.trim();
            const quantityVal = parseFloat(document.getElementById('quantity-input').value) || 0;
            const chosenUnit = document.getElementById('unit-selector').value;
            const targetBlock = document.getElementById('plot-selector').value;
            const replenishProductId = document.getElementById('replenish-selector').value;
            const textNotes = document.getElementById('notes-input').value.trim();

            if (!enterpriseId) { alert('Please select which enterprise this entry belongs to.'); return; }
            if (!commodity) { alert('Please name the commodity harvested.'); return; }
            if (quantityVal <= 0) { alert('Please enter a valid quantity.'); return; }

            // Set loading interface state
            btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span> Synchronizing Data...';
            btn.classList.add('opacity-80', 'cursor-not-allowed');
            btn.disabled = true;

            try {
                // Post live collection block data mapping admin parameters mapping fields
                await db.collection('production_logs').add({
                    commodity: commodity,
                    enterpriseId: enterpriseId,
                    quantityValue: quantityVal,
                    unit: chosenUnit,
                    quantity: `${quantityVal} ${chosenUnit}`,
                    block: targetBlock,
                    notes: textNotes || '',
                    loggedByUid: currentWorker.uid,
                    loggedByName: currentWorker.fullName || currentWorker.email,
                    date: new Date().toISOString()
                });
                if (replenishProductId) {
                    await db.collection('products').doc(replenishProductId).update({ stockQuantity: firebase.firestore.FieldValue.increment(quantityVal) });
                }

                // Success confirmation visual feedback triggers
                btn.classList.add('animate-success');
                btn.innerHTML = '<span class="material-symbols-outlined">task_alt</span> Saved Successfully';
                btn.style.backgroundColor = '#15803d'; // Green success variant
                
                toast.classList.remove('translate-y-48');

                setTimeout(() => {
                    // Reset fields safely
                    btn.innerHTML = '<span class="material-symbols-outlined">check_circle</span> Submit Entry to Dashboard';
                    btn.classList.remove('animate-success', 'opacity-80', 'cursor-not-allowed');
                    btn.style.backgroundColor = ''; 
                    btn.disabled = false;
                    
                    document.getElementById('quantity-input').value = '';
                    document.getElementById('commodity-input').value = '';
                    document.getElementById('notes-input').value = '';
                    
                    setTimeout(() => { hideToast(); }, 3500);
                }, 1200);

            } catch (err) {
                console.error("Firebase submission error: ", err);
                alert("Database Sync Failed. Verify your internal internet connection profiles.");
                btn.innerHTML = '<span class="material-symbols-outlined">check_circle</span> Submit Entry to Dashboard';
                btn.classList.remove('opacity-80', 'cursor-not-allowed');
                btn.disabled = false;
            }
        });

        function hideToast() { document.getElementById('success-toast').classList.add('translate-y-48'); }

        // Boot-load Default Selection Allocation
        selectCategory(document.querySelector('#category-grid button'), 'Dairy');
    
