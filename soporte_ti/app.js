/**
 * SUPPORT PRO v7.1 - CEDULA ENGINE
 * Sistema de acceso simplificado por identidad corporativa.
 */

// 1. CONFIGURACIÓN
const SUPABASE_URL = 'https://cqvuuplzbzcxaiasvhtg.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNxdnV1cGx6YnpjeGFpYXN2aHRnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4MjQ1NDUsImV4cCI6MjA5MTQwMDU0NX0.3xLu-tTdsaZdmaR30yW63SLrcffuasRh79IvFL3j8WI';

let supabaseClient;
let tickets = [];
let categoryChart = null;
let currentProfile = null; // Guardará el perfil del usuario actual

// 2. UTILIDADES
const showToast = (message, type = 'success') => {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
};

const toggleView = (viewId) => {
    document.querySelectorAll('.view-section').forEach(s => s.classList.toggle('active', s.id === viewId));
    document.querySelectorAll('.nav-item').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-view') === viewId));
    if (viewId === 'reports-view') renderCharts();
    
    // Cerrar sidebar automáticamente en móvil al cambiar de vista
    if (window.innerWidth <= 768) {
        toggleSidebar(false);
    }
};

const toggleSidebar = (shouldOpen) => {
    const sidebar = document.getElementById('app-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (shouldOpen) {
        sidebar.classList.add('mobile-open');
        overlay.classList.add('active');
    } else {
        sidebar.classList.remove('mobile-open');
        overlay.classList.remove('active');
    }
};

// 3. INICIALIZACIÓN
async function init() {
    if (typeof supabase === 'undefined') {
        setTimeout(init, 300);
        return;
    }
    supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    // Registrar Service Worker para PWA
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js')
                .then(reg => console.log('PWA lista:', reg.scope))
                .catch(err => console.error('PWA fallo:', err));
        });
    }

    // Revisar si ya hay una sesión guardada en el navegador
    const savedCedula = localStorage.getItem('support_pro_cedula');
    if (savedCedula) {
        validarAcceso(savedCedula);
    } else {
        showAuth();
    }

    setupEventListeners();
}

// 4. LÓGICA DE ACCESO POR CÉDULA
async function validarAcceso(cedula) {
    const { data: profile, error } = await supabaseClient
        .from('perfiles')
        .select('*')
        .eq('cedula', cedula)
        .single();

    if (profile) {
        // Usuario existe -> Entrar directamente
        currentProfile = profile;
        localStorage.setItem('support_pro_cedula', cedula);
        setupApp();
    } else {
        // Usuario no existe -> Mostrar formulario de registro de nombre
        document.getElementById('cedula-form').classList.add('oculto');
        document.getElementById('reg-form').classList.remove('oculto');
        // Guardamos la cédula temporalmente para el registro final
        window.tempCedula = cedula;
    }
}

async function registrarNuevoUsuario(nombre) {
    const cedula = window.tempCedula;
    const { data: newProfile, error } = await supabaseClient
        .from('perfiles')
        .insert([{ 
            cedula: cedula, 
            nombre_completo: nombre, 
            rol: 'usuario',
            email: 'invitado@prodesa.com' // Email por defecto para compatibilidad
        }])
        .select().single();

    if (!error) {
        currentProfile = newProfile;
        localStorage.setItem('support_pro_cedula', cedula);
        setupApp();
        showToast("¡Bienvenido, " + nombre + "!");
    } else {
        alert("Error al registrar: " + error.message);
    }
}

function setupApp() {
    document.getElementById('auth-screen').classList.add('oculto');
    document.getElementById('app-wrapper').classList.remove('oculto');
    
    // Mostrar info del usuario
    document.getElementById('user-display-email').textContent = currentProfile.nombre_completo;
    document.getElementById('user-avatar').textContent = currentProfile.nombre_completo[0].toUpperCase();
    
    // Auto-llenar el nombre en el formulario de tickets
    document.getElementById('tkt-nombre').value = currentProfile.nombre_completo;

    if (currentProfile.rol === 'admin') {
        document.getElementById('nav-admin').classList.remove('oculto');
        document.getElementById('nav-reports').classList.remove('oculto');
        const roleTag = document.getElementById('user-display-role');
        roleTag.textContent = "ADMINISTRADOR";
        roleTag.style.color = "#fbbf24";
    }

    loadTickets();
    subscribeRealtime();
}

function showAuth() {
    document.getElementById('app-wrapper').classList.add('oculto');
    document.getElementById('auth-screen').classList.remove('oculto');
    document.getElementById('cedula-form').classList.remove('oculto');
    document.getElementById('reg-form').classList.add('oculto');
}

// 5. GESTIÓN DE DATOS
async function loadTickets() {
    const { data, error } = await supabaseClient.from('tickets').select('*').order('created_at', { ascending: false });
    if (!error) {
        tickets = data;
        renderTable();
        renderDashboard();
    }
}

function subscribeRealtime() {
    supabaseClient.channel('live-updates').on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, loadTickets).subscribe();
}

function renderTable() {
    const body = document.getElementById('tickets-table-body');
    if (!body) return;
    body.innerHTML = '';
    document.getElementById('table-empty-state').classList.toggle('oculto', tickets.length > 0);

    tickets.forEach(t => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${t.tkt_id}</strong></td>
            <td>${t.usuario}</td>
            <td>${t.departamento}</td>
            <td>${t.categoria}</td>
            <td><span class="status-badge status-${t.estado.toLowerCase()}">${t.estado}</span></td>
            <td>
                ${t.estado === 'Pendiente' ? `<button class="btn-action-resolve" data-id="${t.id}">Resolver</button>` : '✅'}
            </td>
        `;
        body.appendChild(tr);
    });

    body.querySelectorAll('.btn-action-resolve').forEach(btn => {
        btn.onclick = async () => {
            await supabaseClient.from('tickets').update({ estado: 'Resuelto' }).eq('id', btn.getAttribute('data-id'));
            showToast("Ticket resuelto");
        };
    });
}

function renderDashboard() {
    const total = tickets.length;
    const resolved = tickets.filter(t => t.estado === 'Resuelto').length;
    document.getElementById('kpi-total').textContent = total;
    document.getElementById('kpi-resolved').textContent = resolved;
    if (document.getElementById('kpi-efficiency')) {
        document.getElementById('kpi-efficiency').textContent = (total > 0 ? Math.round((resolved/total)*100) : 0) + "%";
    }
    const depts = {};
    tickets.forEach(t => depts[t.departamento] = (depts[t.departamento] || 0) + 1);
    const top = Object.entries(depts).sort((a,b) => b[1] - a[1])[0];
    if (document.getElementById('kpi-top-area')) document.getElementById('kpi-top-area').textContent = top ? top[0] : '-';
}

function renderCharts() {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('category-chart');
    if (!ctx || categoryChart) return;

    const counts = { Hardware: 0, Software: 0, Red: 0, Seguridad: 0 };
    tickets.forEach(t => { if (counts[t.categoria] !== undefined) counts[t.categoria]++; });

    categoryChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: Object.keys(counts),
            datasets: [{
                data: Object.values(counts),
                backgroundColor: ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'],
                borderWidth: 0
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
}

// 6. EVENTOS
function setupEventListeners() {
    // Navegación
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.onclick = () => toggleView(btn.getAttribute('data-view'));
    });

    // Menú móvil
    document.getElementById('btn-menu-toggle').onclick = () => toggleSidebar(true);
    document.getElementById('sidebar-overlay').onclick = () => toggleSidebar(false);
    document.getElementById('btn-sidebar-close').onclick = () => toggleSidebar(false);

    // Login Formulario de Cédula
    document.getElementById('cedula-form').onsubmit = (e) => {
        e.preventDefault();
        const cedula = document.getElementById('auth-cedula').value.trim();
        if (cedula) validarAcceso(cedula);
    };

    // Formulario de Registro
    document.getElementById('reg-form').onsubmit = (e) => {
        e.preventDefault();
        const nombre = document.getElementById('reg-nombre').value.trim();
        if (nombre) registrarNuevoUsuario(nombre);
    };

    // Logout
    document.getElementById('btn-logout').onclick = () => {
        localStorage.removeItem('support_pro_cedula');
        currentProfile = null;
        window.location.reload();
    };

    // Envío de Ticket
    document.getElementById('ticket-form').onsubmit = async (e) => {
        e.preventDefault();
        const t_id = 'TKT-' + Math.floor(Math.random() * 9000 + 1000);
        
        let depto = document.getElementById('tkt-departamento').value.trim();
        depto = depto.charAt(0).toUpperCase() + depto.slice(1).toLowerCase();

        const { error } = await supabaseClient.from('tickets').insert([{
            tkt_id: t_id,
            usuario: document.getElementById('tkt-nombre').value,
            departamento: depto,
            categoria: document.getElementById('tkt-categoria').value,
            descripcion: document.getElementById('tkt-descripcion').value,
            estado: 'Pendiente'
        }]);

        if (!error) {
            showToast("Reporte enviado");
            document.getElementById('ticket-form').classList.add('oculto');
            document.getElementById('success-feedback').classList.remove('oculto');
            document.getElementById('display-ticker-id').textContent = t_id;
        }
    };

    document.getElementById('btn-reset-form').onclick = () => {
        document.getElementById('success-feedback').classList.add('oculto');
        document.getElementById('ticket-form').classList.remove('oculto');
        document.getElementById('ticket-form').reset();
        document.getElementById('tkt-nombre').value = currentProfile.nombre_completo;
    };

    document.getElementById('admin-export-csv').onclick = () => {
        const headers = "ID,Usuario,Departamento,Categoria,Estado,Descripcion\n";
        const rows = tickets.map(t => `${t.tkt_id},${t.usuario},${t.departamento},${t.categoria},${t.estado},"${t.descripcion}"`).join("\n");
        const blob = new Blob([headers + rows], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = "Reporte_SupportPro.csv";
        a.click();
    };

    document.getElementById('admin-clear-db').onclick = async () => {
        if (confirm("¿Limpiar base de datos?")) {
            await supabaseClient.from('tickets').delete().neq('id', 0);
            showToast("Base de datos limpia", "error");
        }
    };
}

init();
