        const firebaseConfig = {
            apiKey: "AIzaSyALoHT8xxViQTT1C18a-_6agkyR9XeMCMc",
            authDomain: "smartcampus-dbit.firebaseapp.com",
            projectId: "smartcampus-dbit",
            storageBucket: "smartcampus-dbit.firebasestorage.app",
            messagingSenderId: "6366353979",
            appId: "1:6366353979:web:2091fcb2cb478774bcda1e",
            measurementId: "G-K5DVBYWQRS"
        };

        let db, auth, firebaseReady = false;
        try {
            firebase.initializeApp(firebaseConfig);
            db = firebase.firestore();
            auth = firebase.auth();
            firebaseReady = true;
        } catch(e) {
            console.warn('Firebase init failed:', e);
        }
// update all delivey fee to 10
        let products = [];
        let cart = [];
        let currentFilter = 'all';
        let searchQuery = '';
        let currentUser = null;   // { uid, fullName, email, phone, ... } from Firestore member profile
        const DELIVERY_FEE = 20.00;  // KES 20 flat delivery fee
        const PAYSTACK_KEY = 'pk_live_48b4fa868492ff7b8639123afebf3e6b606185ed';

        /* ── Real auth guard: Firebase Auth is the source of truth, not just localStorage ── */
        if (firebaseReady) {
            auth.onAuthStateChanged(async (user) => {
                if (!user) {
                    localStorage.removeItem('activeKapkabaiUser');
                    window.location.href = 'join.html';
                    return;
                }
                try {
                    const doc = await db.collection('members').doc(user.uid).get();
                    currentUser = doc.exists ? { uid: user.uid, ...doc.data() } : { uid: user.uid, email: user.email, fullName: user.email };
                } catch(e) {
                    console.warn('Could not load profile, using auth basics:', e);
                    currentUser = { uid: user.uid, email: user.email, fullName: user.email };
                }

                // Blocked account: sign them out of the shop entirely.
                if (currentUser.disabled === true) {
                    document.getElementById('auth-gate').style.display = 'none';
                    document.getElementById('disabled-gate').style.display = 'flex';
                    return;
                }
                // Not yet approved by an admin: show a holding screen, don't let them shop/checkout yet.
                if (currentUser.status && currentUser.status !== 'approved') {
                    document.getElementById('auth-gate').style.display = 'none';
                    document.getElementById('pending-gate').style.display = 'flex';
                    return;
                }

                localStorage.setItem('activeKapkabaiUser', JSON.stringify(currentUser));
                document.getElementById('auth-gate').style.display = 'none';
                loadProducts();
            });
        } else {
            showToast('Connection error. Please refresh.', 'error');
        }

        function logout() {
            localStorage.removeItem('activeKapkabaiUser');
            if (auth) {
                auth.signOut().finally(() => window.location.href = 'index.html');
            } else {
                window.location.href = 'index.html';
            }
        }

        function showToast(msg, type = 'default') {
            const t = document.getElementById('toast');
            t.textContent = msg;
            t.style.background = type === 'error' ? '#dc2626' : type === 'success' ? '#059669' : '#1a1c18';
            t.classList.add('show');
            clearTimeout(t._t);
            t._t = setTimeout(() => t.classList.remove('show'), 3000);
        }

        function loadProducts() {
            if (!firebaseReady) {
                showToast('Connection error. Please refresh.', 'error');
                return;
            }

            db.collection('products').onSnapshot(snapshot => {
                products = [];
                snapshot.forEach(doc => {
                    products.push({ id: doc.id, ...doc.data() });
                });
                // Deep-link support: dairy.html / poultry.html / horticulture.html
                // link here as shop.html?cat=DAIRY to pre-filter the catalog.
                const urlCat = new URLSearchParams(window.location.search).get('cat');
                if (urlCat && !window.__catApplied) {
                    window.__catApplied = true;
                    filterCategory(urlCat.toUpperCase());
                    document.getElementById('shop-catalog-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
                renderProducts();
            }, err => {
                console.error('Product load error:', err);
                showToast('Failed to load products', 'error');
            });
        }

        function renderProducts() {
            const grid = document.getElementById('shop-catalog-grid');
            const empty = document.getElementById('empty-state');

            let filtered = products.filter(p => {
                const matchesCat = currentFilter === 'all' || p.category === currentFilter;
                const matchesSearch = !searchQuery || 
                    (p.name && p.name.toLowerCase().includes(searchQuery)) ||
                    (p.description && p.description.toLowerCase().includes(searchQuery));
                return matchesCat && matchesSearch && p.available !== false;
            });

            document.getElementById('results-count').textContent = `${filtered.length} product${filtered.length !== 1 ? 's' : ''} available`;

            if (filtered.length === 0) {
                grid.innerHTML = '';
                empty.classList.remove('hidden');
                return;
            }

            empty.classList.add('hidden');
            grid.innerHTML = filtered.map((p, i) => {
                const tracked = p.stockQuantity != null;
                const outOfStock = tracked && p.stockQuantity <= 0;
                const lowStock = tracked && !outOfStock && p.lowStockThreshold != null && p.stockQuantity <= p.lowStockThreshold;
                const unavailable = p.available === false || outOfStock;
                const stockBadge = outOfStock
                    ? '<span class="bg-white/90 text-[#012d1d] text-xs font-bold px-4 py-2 rounded-full">SOLD OUT</span>'
                    : (lowStock ? `<span class="bg-amber-400 text-[#012d1d] text-[10px] font-bold px-3 py-1 rounded-full">ONLY ${p.stockQuantity} LEFT</span>` : '');
                return `
                <div class="product-card bg-white rounded-2xl border border-[#e2e3db] overflow-hidden flex flex-col animate-fade-up" style="animation-delay: ${i * 0.05}s">
                    <div class="relative h-52 overflow-hidden bg-gray-100">
                        <img src="${p.imageUrl || 'https://via.placeholder.com/400x300/f0f2ea/5d6b60?text=No+Image'}" 
                             alt="${p.name}" 
                             class="card-img w-full h-full object-cover"
                             onerror="this.src='https://via.placeholder.com/400x300/f0f2ea/5d6b60?text=No+Image'">
                        <div class="absolute top-3 left-3">
                            <span class="bg-[#012d1d]/90 text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider backdrop-blur-sm">
                                ${p.category || 'General'}
                            </span>
                        </div>
                        ${lowStock ? `<div class="absolute top-3 right-3">${stockBadge}</div>` : ''}
                        ${outOfStock ? `<div class="absolute inset-0 bg-black/40 flex items-center justify-center">${stockBadge}</div>` : (p.available === false ? '<div class="absolute inset-0 bg-black/40 flex items-center justify-center"><span class="bg-white/90 text-[#012d1d] text-xs font-bold px-4 py-2 rounded-full">SOLD OUT</span></div>' : '')}
                    </div>
                    <div class="p-4 flex flex-col flex-1">
                        <h4 class="font-bold text-[#012d1d] text-base leading-tight">${p.name || 'Unnamed Product'}</h4>
                        <p class="text-xs text-[#5d6b60] mt-1.5 line-clamp-2 leading-relaxed flex-1">${p.description || 'Fresh produce from Kapkabai Farm'}</p>
                        <div class="flex items-end justify-between mt-4 pt-3 border-t border-[#e2e3db]">
                            <div>
                                <span class="text-[10px] text-[#5d6b60] uppercase tracking-wider font-semibold">Price</span>
                                <div class="font-mono text-xl font-bold text-[#012d1d]">KES ${(p.price || 0).toFixed(2)}</div>
                            </div>
                            <button onclick="addToCart('${p.id}')" 
                                    class="add-btn bg-[#edefe7] text-[#012d1d] px-4 py-2.5 rounded-xl text-xs font-bold border border-[#e2e3db] flex items-center gap-1.5 active:scale-95 transition-transform ${unavailable ? 'opacity-40 cursor-not-allowed' : ''}"
                                    ${unavailable ? 'disabled' : ''}>
                                <span class="material-symbols-outlined text-sm">add_shopping_cart</span>
                                Add
                            </button>
                        </div>
                    </div>
                </div>
            `;
            }).join('');
        }

        function filterCategory(cat) {
            currentFilter = cat;
            document.querySelectorAll('.filter-chip').forEach(btn => {
                const isActive = btn.dataset.cat === cat;
                btn.classList.toggle('active', isActive);
                if (isActive) {
                    btn.classList.remove('bg-white', 'text-[#1a1c18]');
                    btn.classList.add('bg-[#012d1d]', 'text-white');
                } else {
                    btn.classList.remove('bg-[#012d1d]', 'text-white');
                    btn.classList.add('bg-white', 'text-[#1a1c18]');
                }
            });
            renderProducts();
        }

        ['search-input', 'mobile-search'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', (e) => {
                    searchQuery = e.target.value.toLowerCase().trim();
                    renderProducts();
                });
            }
        });

        function addToCart(productId) {
            const product = products.find(p => p.id === productId);
            if (!product || product.available === false) return;
            if (product.stockQuantity != null && product.stockQuantity <= 0) { showToast(`${product.name} is out of stock`, 'error'); return; }

            const existing = cart.find(item => item.id === productId);
            const currentQtyInCart = existing ? existing.quantity : 0;
            if (product.stockQuantity != null && currentQtyInCart + 1 > product.stockQuantity) {
                showToast(`Only ${product.stockQuantity} of ${product.name} available`, 'error');
                return;
            }
            if (existing) {
                existing.quantity++;
            } else {
                cart.push({
                    id: product.id,
                    name: product.name,
                    price: parseFloat(product.price) || 0,
                    imageUrl: product.imageUrl,
                    quantity: 1
                });
            }

            updateCartUI();
            showToast(`${product.name} added to basket`, 'success');

            if (cart.length === 1 && window.innerWidth < 640) {
                document.getElementById('mobile-cart-bar').classList.remove('hidden');
            }
        }

        function removeFromCart(productId) {
            cart = cart.filter(item => item.id !== productId);
            updateCartUI();
        }

        function updateQuantity(productId, delta) {
            const item = cart.find(item => item.id === productId);
            if (!item) return;

            if (delta > 0) {
                const product = products.find(p => p.id === productId);
                if (product && product.stockQuantity != null && item.quantity + delta > product.stockQuantity) {
                    showToast(`Only ${product.stockQuantity} of ${product.name} available`, 'error');
                    return;
                }
            }
            item.quantity += delta;
            if (item.quantity <= 0) {
                removeFromCart(productId);
                return;
            }
            updateCartUI();
        }

        function updateCartUI() {
            const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
            const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
            const total = subtotal + DELIVERY_FEE;

            const badge = document.getElementById('cart-badge');
            badge.textContent = totalItems;
            badge.classList.toggle('hidden', totalItems === 0);

            const mobileBar = document.getElementById('mobile-cart-bar');
            if (totalItems > 0) {
                mobileBar.classList.remove('hidden');
                document.getElementById('mobile-cart-count').textContent = totalItems;
                document.getElementById('mobile-cart-total').textContent = total.toFixed(2);
            } else {
                mobileBar.classList.add('hidden');
            }

            const container = document.getElementById('cart-items-feed');
            document.getElementById('cart-item-count').textContent = `${totalItems} item${totalItems !== 1 ? 's' : ''}`;

            if (cart.length === 0) {
                container.innerHTML = `
                    <div class="text-center py-12">
                        <div class="w-16 h-16 bg-[#edefe7] rounded-full flex items-center justify-center mx-auto mb-3">
                            <span class="material-symbols-outlined text-3xl text-[#5d6b60]/40">shopping_basket</span>
                        </div>
                        <p class="text-sm text-[#5d6b60] font-medium">Your basket is empty</p>
                        <p class="text-xs text-[#5d6b60]/60 mt-1">Add some fresh produce to get started</p>
                    </div>
                `;
                document.getElementById('checkout-btn').disabled = true;
            } else {
                container.innerHTML = cart.map(item => `
                    <div class="flex gap-3 bg-white p-3 rounded-xl border border-[#e2e3db] shadow-sm">
                        <img src="${item.imageUrl || 'https://via.placeholder.com/80x80/f0f2ea/5d6b60?text=No+Image'}" 
                             class="w-16 h-16 object-cover rounded-lg border border-[#e2e3db] flex-shrink-0"
                             onerror="this.src='https://via.placeholder.com/80x80/f0f2ea/5d6b60?text=No+Image'">
                        <div class="flex-1 min-w-0">
                            <h5 class="font-bold text-[#012d1d] text-sm truncate">${item.name}</h5>
                            <p class="text-xs text-[#5d6b60] font-mono mt-0.5">KES ${item.price.toFixed(2)} each</p>
                            <div class="flex items-center justify-between mt-2">
                                <div class="qty-stepper flex items-center border border-[#e2e3db] rounded-lg overflow-hidden bg-white">
                                    <button onclick="updateQuantity('${item.id}', -1)" class="px-2.5 py-1 text-[#012d1d] hover:bg-[#edefe7] font-bold text-sm">−</button>
                                    <span class="px-3 font-mono font-bold text-sm text-[#012d1d] min-w-[2rem] text-center">${item.quantity}</span>
                                    <button onclick="updateQuantity('${item.id}', 1)" class="px-2.5 py-1 text-[#012d1d] hover:bg-[#edefe7] font-bold text-sm">+</button>
                                </div>
                                <span class="font-mono font-bold text-[#012d1d] text-sm">KES ${(item.price * item.quantity).toFixed(2)}</span>
                            </div>
                        </div>
                        <button onclick="removeFromCart('${item.id}')" class="text-[#5d6b60] hover:text-red-500 transition-colors self-start p-1">
                            <span class="material-symbols-outlined text-lg">delete</span>
                        </button>
                    </div>
                `).join('');
                document.getElementById('checkout-btn').disabled = false;
            }

            document.getElementById('cart-subtotal').textContent = subtotal.toFixed(2);
            document.getElementById('cart-total').textContent = total.toFixed(2);
        }

        function toggleCart() {
            const drawer = document.getElementById('cart-drawer');
            const backdrop = document.getElementById('cart-backdrop');
            const mobileBar = document.getElementById('mobile-cart-bar');
            const isOpen = drawer.classList.contains('open');

            if (isOpen) {
                drawer.classList.remove('open');
                backdrop.classList.remove('visible');
                document.body.style.overflow = '';
                if (cart.length > 0) mobileBar.classList.remove('hidden');
            } else {
                drawer.classList.add('open');
                backdrop.classList.add('visible');
                document.body.style.overflow = 'hidden';
                mobileBar.classList.add('hidden');
            }
        }

        function initiateCheckout() {
            if (cart.length === 0) return;

            const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
            const total = subtotal + DELIVERY_FEE;

            const itemsContainer = document.getElementById('checkout-items');
            itemsContainer.innerHTML = cart.map(item => `
                <div class="flex justify-between text-sm">
                    <span class="text-[#5d6b60]">${item.name} × ${item.quantity}</span>
                    <span class="font-mono font-semibold text-[#012d1d]">KES ${(item.price * item.quantity).toFixed(2)}</span>
                </div>
            `).join('');

            document.getElementById('checkout-total').textContent = total.toFixed(2);
            document.getElementById('pay-btn-amount').textContent = total.toFixed(2);

            const user = currentUser || {};
            if (user.fullName) {
                const names = user.fullName.split(' ');
                document.getElementById('checkout-fname').value = names[0] || '';
                document.getElementById('checkout-lname').value = names.slice(1).join(' ') || '';
            }
            if (user.email) document.getElementById('checkout-email').value = user.email;
            if (user.phone) document.getElementById('checkout-phone').value = user.phone;

            document.getElementById('checkout-lat').value = '';
            document.getElementById('checkout-lng').value = '';
            document.getElementById('gps-status').classList.add('hidden');

            const modal = document.getElementById('checkout-modal');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => modal.querySelector('.pay-modal').classList.add('show'), 10);

            toggleCart();
        }

        function closeCheckout() {
            const modal = document.getElementById('checkout-modal');
            modal.querySelector('.pay-modal').classList.remove('show');
            setTimeout(() => {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }, 250);
        }

        /* ── GPS: auto-detect delivery location, like Uber Eats / Jumia ── */
        function setGpsStatus(text, state) {
            const el = document.getElementById('gps-status');
            el.textContent = text;
            el.classList.remove('hidden');
            el.className = 'text-[11px] mt-1 ' + (state === 'error' ? 'text-red-600' : state === 'success' ? 'text-[#5da32e] font-semibold' : 'text-[#5d6b60]');
        }

        function useMyLocation() {
            const btn = document.getElementById('gps-btn');
            const icon = document.getElementById('gps-icon');

            if (!navigator.geolocation) {
                setGpsStatus('Your browser doesn\'t support location detection. Please type your address.', 'error');
                return;
            }

            btn.disabled = true;
            icon.classList.add('animate-spin');
            icon.textContent = 'progress_activity';
            setGpsStatus('Getting your location…', 'default');

            navigator.geolocation.getCurrentPosition(
                async (position) => {
                    const { latitude, longitude } = position.coords;
                    document.getElementById('checkout-lat').value = latitude;
                    document.getElementById('checkout-lng').value = longitude;

                    setGpsStatus('Location found. Looking up your address…', 'default');

                    try {
                        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1`, {
                            headers: { 'Accept': 'application/json' }
                        });
                        const data = await res.json();
                        const addressText = data.display_name || `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`;
                        document.getElementById('checkout-address').value = addressText;
                        setGpsStatus('📍 Location detected — feel free to edit the details above.', 'success');
                        showToast('Location found and added to your address', 'success');
                    } catch (err) {
                        console.warn('Reverse geocoding failed:', err);
                        document.getElementById('checkout-address').value = `GPS Pin — Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)} (please add landmark/estate details)`;
                        setGpsStatus('📍 GPS pin captured — please add a landmark or estate name.', 'success');
                    } finally {
                        btn.disabled = false;
                        icon.classList.remove('animate-spin');
                        icon.textContent = 'my_location';
                    }
                },
                (error) => {
                    btn.disabled = false;
                    icon.classList.remove('animate-spin');
                    icon.textContent = 'my_location';
                    let msg = 'Could not get your location. Please type your address.';
                    if (error.code === error.PERMISSION_DENIED) msg = 'Location access denied. Please allow location, or type your address manually.';
                    else if (error.code === error.TIMEOUT) msg = 'Location request timed out. Please try again or type your address.';
                    setGpsStatus(msg, 'error');
                },
                { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
            );
        }

        async function processPayment() {
            const fname = document.getElementById('checkout-fname').value.trim();
            const lname = document.getElementById('checkout-lname').value.trim();
            const email = document.getElementById('checkout-email').value.trim();
            const phone = document.getElementById('checkout-phone').value.trim();
            const address = document.getElementById('checkout-address').value.trim();

            if (!fname || !lname || !email || !phone || !address) {
                showToast('Please fill in all delivery details', 'error');
                return;
            }

            const payBtn = document.getElementById('pay-btn');
            payBtn.disabled = true;
            payBtn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span> Checking stock...';

            // Verify stock is actually still available before taking payment —
            // best-effort check to avoid charging a buyer for something that
            // sold out moments earlier. Final, authoritative enforcement still
            // happens in the atomic transaction in completeOrder().
            if (firebaseReady) {
                try {
                    for (const item of cart) {
                        const snap = await db.collection('products').doc(item.id).get();
                        if (snap.exists) {
                            const d = snap.data();
                            if (d.stockQuantity != null && d.stockQuantity < item.quantity) {
                                showToast(`Sorry, only ${d.stockQuantity} of ${item.name} left in stock. Please update your basket.`, 'error');
                                payBtn.disabled = false;
                                payBtn.innerHTML = '<span class="material-symbols-outlined">lock</span> Pay Now';
                                return;
                            }
                        }
                    }
                } catch (e) { console.warn('Stock pre-check failed, continuing:', e); }
            }

            const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
            const totalAmount = subtotal + DELIVERY_FEE;
            const amountInKobo = Math.round(totalAmount * 100);

            payBtn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span> Processing...';
const paystack = new PaystackPop();
            paystack.newTransaction({
                key: PAYSTACK_KEY,
                email: email,
                amount: amountInKobo,
                currency: 'KES',
                firstName: fname,
                lastName: lname,
                phone: phone,
                reference: 'KAP-' + Date.now(),
                metadata: {
                    custom_fields: [
                        { display_name: "First Name", variable_name: "first_name", value: fname },
                        { display_name: "Last Name", variable_name: "last_name", value: lname },
                        { display_name: "Phone", variable_name: "phone", value: phone },
                        { display_name: "Address", variable_name: "address", value: address },
                        { display_name: "GPS Location", variable_name: "gps_location", value: (document.getElementById('checkout-lat').value ? `${document.getElementById('checkout-lat').value}, ${document.getElementById('checkout-lng').value}` : 'Not shared') },
                        { display_name: "Cart Items", variable_name: "cart_items", value: cart.map(i => `${i.name} x${i.quantity}`).join(', ') }
                    ]
                },
                onSuccess: function(transaction) {
                    completeOrder(transaction.reference, totalAmount);
                },
                onCancel: function() {
                    payBtn.disabled = false;
                    payBtn.innerHTML = '<span class="material-symbols-outlined">lock</span> Pay KES ' + totalAmount.toFixed(2) + ' Now';
                    showToast('Payment cancelled. Your items are still in the basket.', 'default');
                },
                onError: function(error) {
                    payBtn.disabled = false;
                    payBtn.innerHTML = '<span class="material-symbols-outlined">lock</span> Pay KES ' + totalAmount.toFixed(2) + ' Now';
                    showToast('Payment error: ' + (error && error.message ? error.message : 'please try again'), 'error');
                }
            });
        }

        let lastInvoiceOrderData = null;

        async function completeOrder(reference, amount) {
            const fname = document.getElementById('checkout-fname').value.trim();
            const lname = document.getElementById('checkout-lname').value.trim();
            const email = document.getElementById('checkout-email').value.trim();
            const phone = document.getElementById('checkout-phone').value.trim();
            const address = document.getElementById('checkout-address').value.trim();
            const lat = document.getElementById('checkout-lat').value;
            const lng = document.getElementById('checkout-lng').value;

            // A short, human-readable invoice number — generated the moment the
            // order is created, so every buyer gets one automatically without
            // waiting on the admin to do anything.
            const invoiceNumber = 'INV-' + new Date().toISOString().slice(0, 7).replace('-', '') + '-' + reference.slice(-6).toUpperCase();

            const orderData = {
                buyerUid: currentUser ? currentUser.uid : null,
                buyerName: `${fname} ${lname}`,
                buyerEmail: email,
                buyerPhone: phone,
                deliveryAddress: address,
                deliveryLat: lat ? parseFloat(lat) : null,
                deliveryLng: lng ? parseFloat(lng) : null,
                items: cart.map(item => ({
                    id: item.id,
                    name: item.name,
                    price: item.price,
                    quantity: item.quantity
                })),
                subtotal: cart.reduce((sum, item) => sum + (item.price * item.quantity), 0),
                deliveryFee: DELIVERY_FEE,
                totalAmount: amount,
                paystackRef: reference,
                invoiceNumber: invoiceNumber,
                paymentStatus: 'Paid',
                status: 'Pending',
                date: new Date().toISOString()
            };

            try {
                if (firebaseReady) {
                    // Atomic: verify + decrement stock and create the order together.
                    // Payment has already been collected by this point, so if stock
                    // genuinely ran out in the meantime we still record the order
                    // (the buyer paid and must be fulfilled/refunded by the farm)
                    // but flag it for the admin to follow up on, rather than losing
                    // the order entirely or double-selling silently.
                    await db.runTransaction(async (tx) => {
                        const refs = cart.map(item => db.collection('products').doc(item.id));
                        const snaps = [];
                        for (const ref of refs) snaps.push(await tx.get(ref));
                        let stockConflict = false;
                        snaps.forEach((snap, i) => {
                            if (!snap.exists) return;
                            const d = snap.data();
                            if (d.stockQuantity != null) {
                                const newQty = d.stockQuantity - cart[i].quantity;
                                if (newQty < 0) stockConflict = true;
                                tx.update(refs[i], {
                                    stockQuantity: Math.max(newQty, 0),
                                    soldCount: firebase.firestore.FieldValue.increment(cart[i].quantity)
                                });
                            }
                        });
                        const orderRef = db.collection('orders').doc();
                        tx.set(orderRef, Object.assign({}, orderData, { stockConflict }));
                    });
                }

                lastInvoiceOrderData = orderData;
                document.getElementById('success-ref').textContent = reference;
                document.getElementById('success-invoice').textContent = invoiceNumber;
                document.getElementById('success-amount').textContent = amount.toFixed(2);

                closeCheckout();

                const successModal = document.getElementById('success-modal');
                successModal.classList.remove('hidden');
                successModal.classList.add('flex');
                setTimeout(() => successModal.querySelector('.pay-modal').classList.add('show'), 10);

                // Automatically generate and offer the buyer's invoice — they
                // don't have to wait for the admin to send one.
                setTimeout(() => downloadLastInvoice(true), 400);

                cart = [];
                updateCartUI();

            } catch (err) {
                console.error('Order save error:', err);
                showToast('Payment received but order save failed. Contact support.', 'error');
            }
        }

        // ── Buyer-facing invoice (auto-generated, downloadable any time from the success screen) ──
        function downloadLastInvoice(silent) {
            if (!lastInvoiceOrderData) { if(!silent) showToast('No recent order to invoice', 'error'); return; }
            if (typeof window.jspdf === 'undefined') { if(!silent) showToast('PDF library unavailable — check your connection', 'error'); return; }
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            const o = lastInvoiceOrderData;
            doc.setFontSize(18); doc.setTextColor(1, 45, 29); doc.text('KAPKABAI FARM', 14, 20);
            doc.setFontSize(10); doc.setTextColor(100); doc.text('Moiben, Uasin Gishu County, Kenya', 14, 26);
            doc.setFontSize(14); doc.setTextColor(1, 45, 29); doc.text('INVOICE', 160, 20);
            doc.setFontSize(9); doc.setTextColor(100);
            doc.text('Invoice No: ' + o.invoiceNumber, 140, 27);
            doc.text('Date: ' + new Date(o.date).toLocaleDateString('en-KE'), 140, 32);
            doc.text('Ref: ' + o.paystackRef, 140, 37);
            doc.setFontSize(10); doc.setTextColor(30);
            doc.text('Billed To:', 14, 45);
            doc.setFontSize(9); doc.setTextColor(80);
            doc.text(o.buyerName, 14, 51);
            doc.text(o.deliveryAddress || '', 14, 56);
            doc.text((o.buyerPhone || '') + (o.buyerPhone && o.buyerEmail ? '  ·  ' : '') + (o.buyerEmail || ''), 14, 61);

            const rows = o.items.map(i => [i.name, String(i.quantity), 'KES ' + i.price.toLocaleString(), 'KES ' + (i.price * i.quantity).toLocaleString()]);
            doc.autoTable({
                head: [['Item', 'Qty', 'Unit Price', 'Subtotal']],
                body: rows, startY: 70, theme: 'grid',
                headStyles: { fillColor: [1, 45, 29] }, styles: { fontSize: 9 }
            });
            let y = (doc.lastAutoTable?.finalY || 70) + 10;
            doc.setFontSize(10); doc.setTextColor(30);
            doc.text('Subtotal: KES ' + o.subtotal.toLocaleString(), 140, y);
            doc.text('Delivery Fee: KES ' + o.deliveryFee.toLocaleString(), 140, y + 6);
            doc.setFontSize(12); doc.setTextColor(1, 45, 29);
            doc.text('Total Paid: KES ' + o.totalAmount.toLocaleString(), 140, y + 14);
            doc.setFontSize(9); doc.setTextColor(120);
            doc.text('Thank you for supporting Kapkabai Farm.', 14, y + 25);
            doc.save(`Kapkabai_${o.invoiceNumber}.pdf`);
            if(!silent) showToast('Invoice downloaded', 'success');
        }

        function closeSuccess() {
            const modal = document.getElementById('success-modal');
            modal.querySelector('.pay-modal').classList.remove('show');
            setTimeout(() => {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }, 250);
        }

        /* ── MY ORDERS ── */
        async function openOrders() {
            const modal = document.getElementById('orders-modal');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => modal.querySelector('.pay-modal').classList.add('show'), 10);

            const list = document.getElementById('orders-list');
            list.innerHTML = `
                <div class="text-center py-10">
                    <span class="material-symbols-outlined animate-spin text-3xl text-[#5d6b60]/50">progress_activity</span>
                    <p class="text-sm text-[#5d6b60] mt-2">Loading your orders…</p>
                </div>`;

            if (!currentUser || !firebaseReady) {
                list.innerHTML = `<p class="text-center text-sm text-[#5d6b60] py-10">Could not load orders. Please refresh.</p>`;
                return;
            }

            try {
                const snapshot = await db.collection('orders').where('buyerUid', '==', currentUser.uid).get();
                let orders = [];
                snapshot.forEach(doc => orders.push({ id: doc.id, ...doc.data() }));
                orders.sort((a, b) => new Date(b.date) - new Date(a.date));

                if (orders.length === 0) {
                    list.innerHTML = `
                        <div class="text-center py-12">
                            <span class="material-symbols-outlined text-4xl text-[#5d6b60]/40">receipt_long</span>
                            <p class="text-sm text-[#5d6b60] font-medium mt-3">No orders yet</p>
                            <p class="text-xs text-[#5d6b60]/60 mt-1">Your past purchases will show up here.</p>
                        </div>`;
                    return;
                }

                const statusColor = s => s === 'Delivered' ? 'bg-green-100 text-green-700' : s === 'Cancelled' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700';

                list.innerHTML = orders.map(o => `
                    <div class="border border-[#e2e3db] rounded-xl p-4">
                        <div class="flex items-center justify-between mb-2">
                            <span class="font-mono text-xs font-bold text-[#012d1d]">${o.paystackRef || o.id}</span>
                            <span class="text-[10px] font-bold px-2.5 py-1 rounded-full ${statusColor(o.status)}">${o.status || 'Pending'}</span>
                        </div>
                        <p class="text-xs text-[#5d6b60] mb-2">${o.date ? new Date(o.date).toLocaleString() : ''}</p>
                        ${o.deliveryAddress ? `
                        <div class="flex items-start gap-1.5 mb-2 text-xs text-[#414844] bg-[#f9faf2] rounded-lg p-2">
                            <span class="material-symbols-outlined text-sm text-[#5da32e]">location_on</span>
                            <span class="flex-1">${o.deliveryAddress}</span>
                            ${(o.deliveryLat && o.deliveryLng) ? `<a href="https://maps.google.com/?q=${o.deliveryLat},${o.deliveryLng}" target="_blank" class="text-[#5da32e] font-bold whitespace-nowrap hover:underline">View map</a>` : ''}
                        </div>` : ''}
                        <div class="space-y-1 mb-2">
                            ${(o.items || []).map(it => `
                                <div class="flex justify-between text-xs text-[#414844]">
                                    <span>${it.name} × ${it.quantity}</span>
                                    <span class="font-mono">KES ${(it.price * it.quantity).toFixed(2)}</span>
                                </div>`).join('')}
                        </div>
                        <div class="flex justify-between pt-2 border-t border-dashed border-[#e2e3db] font-bold text-sm text-[#012d1d]">
                            <span>Total</span>
                            <span class="font-mono">KES ${(o.totalAmount || 0).toFixed(2)}</span>
                        </div>
                    </div>
                `).join('');
            } catch (err) {
                console.error('Orders load error:', err);
                list.innerHTML = `<p class="text-center text-sm text-[#5d6b60] py-10">Couldn't load orders right now. Please try again.</p>`;
            }
        }

        function closeOrders() {
            const modal = document.getElementById('orders-modal');
            modal.querySelector('.pay-modal').classList.remove('show');
            setTimeout(() => {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }, 250);
        }

        /* ── ACCOUNT / CHANGE PASSWORD ── */
        function openAccount() {
            document.getElementById('account-email').textContent = currentUser ? currentUser.email : '';
            document.getElementById('current-password').value = '';
            document.getElementById('new-password').value = '';
            document.getElementById('confirm-password').value = '';
            const msg = document.getElementById('password-msg');
            msg.classList.add('hidden');
            msg.textContent = '';

            const modal = document.getElementById('account-modal');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => modal.querySelector('.pay-modal').classList.add('show'), 10);
        }

        function closeAccount() {
            const modal = document.getElementById('account-modal');
            modal.querySelector('.pay-modal').classList.remove('show');
            setTimeout(() => {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }, 250);
        }

        function showPasswordMsg(text, isError) {
            const msg = document.getElementById('password-msg');
            msg.textContent = text;
            msg.classList.remove('hidden');
            msg.className = 'text-sm rounded-xl p-3 ' + (isError ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-[#8ed94f]/15 text-[#012d1d] border border-[#8ed94f]/40');
        }

        async function changePassword() {
            const currentPass = document.getElementById('current-password').value;
            const newPass = document.getElementById('new-password').value;
            const confirmPass = document.getElementById('confirm-password').value;

            if (!currentPass || !newPass) { showPasswordMsg('Please fill in both password fields.', true); return; }
            if (newPass.length < 6) { showPasswordMsg('New password must be at least 6 characters.', true); return; }
            if (newPass !== confirmPass) { showPasswordMsg('New passwords do not match.', true); return; }
            if (!auth || !auth.currentUser) { showPasswordMsg('Session error. Please log in again.', true); return; }

            const btn = document.getElementById('change-password-btn');
            btn.disabled = true;
            btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-sm">progress_activity</span> Updating…';

            try {
                const cred = firebase.auth.EmailAuthProvider.credential(auth.currentUser.email, currentPass);
                await auth.currentUser.reauthenticateWithCredential(cred);
                await auth.currentUser.updatePassword(newPass);
                showPasswordMsg('Password updated successfully.', false);
                document.getElementById('current-password').value = '';
                document.getElementById('new-password').value = '';
                document.getElementById('confirm-password').value = '';
            } catch (err) {
                console.error(err);
                let msg = 'Could not update password. Please try again.';
                if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') msg = 'Current password is incorrect.';
                if (err.code === 'auth/weak-password') msg = 'New password is too weak.';
                if (err.code === 'auth/too-many-requests') msg = 'Too many attempts. Please wait and try again.';
                showPasswordMsg(msg, true);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<span class="material-symbols-outlined text-sm">lock_reset</span> Update Password';
            }
        }
    
