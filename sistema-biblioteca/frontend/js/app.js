const { createApp, ref, reactive, computed, onMounted } = Vue;

const ROLES = {
  administrador: "Administrador",
  bibliotecario: "Bibliotecario",
  lector: "Lector",
};

const MENU = {
  lector: [
    { id: "catalogo", label: "Catálogo" },
    { id: "mis", label: "Mis préstamos" },
  ],
  bibliotecario: [
    { id: "catalogo", label: "Catálogo" },
    { id: "prestamos", label: "Préstamos" },
    { id: "usuarios", label: "Usuarios" },
  ],
  administrador: [
    { id: "catalogo", label: "Catálogo" },
    { id: "prestamos", label: "Préstamos" },
    { id: "usuarios", label: "Usuarios" },
    { id: "reportes", label: "Reportes" },
  ],
};

// Iconos de línea (trazo plano) para el menú
const ICONS = {
  catalogo: '<path d="M12 6.5C10.5 5.3 8.3 4.8 5 5v13c3.3-.2 5.5.3 7 1.5 1.5-1.2 3.7-1.7 7-1.5V5c-3.3-.2-5.5.3-7 1.5zM12 6.5v13"/>',
  mis: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  prestamos: '<path d="M7 3.5h10v17l-5-4-5 4z"/>',
  usuarios: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-4 3.5-6 7-6s6.2 2 7 6"/>',
  reportes: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
};

const SPINES =["#0f5a45", "#2f4b7c", "#8a3b2e", "#b07d1c", "#5b4a8a", "#3f6f78", "#7a4a63", "#4d5a2c"];

createApp({
  setup() {
    // ---------- Estado general ----------
    const user = ref(null);
    const view = ref("catalogo");
    const arrancando = ref(true);
    const cargando = ref(false);
    const busy = ref(false);
    const toasts = ref([]);
    let toastId = 0;

    function toast(texto, tipo = "ok") {
      const id = ++toastId;
      toasts.value.push({ id, texto, tipo });
      setTimeout(() => (toasts.value = toasts.value.filter((t) => t.id !== id)), 5000);
    }

    // Ejecuta una acción mostrando errores como aviso. Devuelve { ok, data }.
    async function actuar(fn, exito) {
      busy.value = true;
      try {
        const data = await fn();
        if (exito) toast(exito);
        return { ok: true, data };
      } catch (e) {
        toast(e.message, "error");
        return { ok: false };
      } finally {
        busy.value = false;
      }
    }

    // ---------- Datos ----------
    const libros = ref([]);
    const usuarios = ref([]);
    const activos = ref([]);
    const activosOk = ref(true);
    const misPrestamos = ref([]);
    const masPrestados = ref([]);
    const morosos = ref([]);

    const esAdmin = computed(() => user.value?.rol === "administrador");
    const esStaff = computed(() => ["administrador", "bibliotecario"].includes(user.value?.rol));
    const esLector = computed(() => user.value?.rol === "lector");
    const menu = computed(() =>
      user.value ? MENU[user.value.rol].map((n) => ({ ...n, icon: ICONS[n.id] })) : []
    );
    const iniciales = computed(() =>
      (user.value?.nombre || "?").split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase()
    );

    // ejemplar_id -> { codigo, titulo }
    const ejemplarIndex = computed(() => {
      const m = {};
      for (const l of libros.value)
        for (const e of l.ejemplares) m[e.id] = { codigo: e.codigo, titulo: l.titulo, autor: l.autor };
      return m;
    });
    const usuarioIndex = computed(() => {
      const m = {};
      for (const u of usuarios.value) m[u.id] = u;
      return m;
    });

    async function cargarLibros() { libros.value = await API.libros(); }
    async function cargarUsuarios() { usuarios.value = await API.usuarios(); }
    async function cargarActivos() {
      try {
        activos.value = await API.repActivos();
        activosOk.value = true;
      } catch (e) {
        if (e.status === 403) { activosOk.value = false; activos.value = []; }
        else throw e;
      }
    }
    async function cargarMis() { misPrestamos.value = await API.misPrestamos(); }

    async function cargarVista(v) {
      cargando.value = true;
      try {
        if (v === "catalogo") await cargarLibros();
        if (v === "mis") await Promise.all([cargarLibros(), cargarMis()]);
        if (v === "prestamos") await Promise.all([cargarLibros(), cargarUsuarios(), cargarActivos()]);
        if (v === "usuarios") await cargarUsuarios();
        if (v === "reportes")
          [masPrestados.value, morosos.value] = await Promise.all([
            API.repMasPrestados(), API.repMorosos(), cargarLibros(), cargarUsuarios(), cargarActivos(),
          ]);
      } catch (e) {
        toast(e.message, "error");
      } finally {
        cargando.value = false;
      }
    }

    function ir(v) {
      view.value = v;
      cargarVista(v);
    }

    // ---------- Sesión ----------
    const modo = ref("login");
    const authError = ref("");
    const loginForm = reactive({ documento: "", contrasena: "" });
    const regForm = reactive({ nombre: "", documento: "", correo: "", contrasena: "" });

    async function iniciarSesion() {
      user.value = await API.me();
      ir("catalogo");
    }

    async function entrar() {
      authError.value = "";
      busy.value = true;
      try {
        const t = await API.login(loginForm.documento.trim(), loginForm.contrasena);
        API.token.set(t.access_token);
        await iniciarSesion();
        loginForm.contrasena = "";
      } catch (e) {
        authError.value = e.message;
      } finally {
        busy.value = false;
      }
    }

    async function registrarme() {
      authError.value = "";
      busy.value = true;
      try {
        await API.registro({
          nombre: regForm.nombre.trim(),
          documento: regForm.documento.trim(),
          correo: regForm.correo.trim(),
          contrasena: regForm.contrasena,
        });
        const t = await API.login(regForm.documento.trim(), regForm.contrasena);
        API.token.set(t.access_token);
        await iniciarSesion();
        Object.assign(regForm, { nombre: "", documento: "", correo: "", contrasena: "" });
        toast("Cuenta creada. Ya puedes buscar y reservar libros.");
      } catch (e) {
        authError.value = e.message;
      } finally {
        busy.value = false;
      }
    }

    function salir() {
      API.token.set(null);
      user.value = null;
      libros.value = []; usuarios.value = []; activos.value = []; misPrestamos.value = [];
      modo.value = "login";
    }

    API.onUnauthorized(() => {
      if (user.value) {
        salir();
        authError.value = "Tu sesión expiró. Ingresa de nuevo.";
      }
    });

    // ---------- Formato ----------
    const fmtFecha = (iso) =>
      iso ? new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }) : "—";
    const moneda = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
    const fmtMoneda = (v) => moneda.format(v || 0);
    const rolLabel = (r) => ROLES[r] || r;
    function spine(cat) {
      let h = 0;
      for (const c of cat || "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
      return SPINES[h % SPINES.length];
    }
    const disponibles = (l) => l.ejemplares.filter((e) => e.estado === "disponible").length;
    function vencido(p) {
      return p.estado === "activo" && new Date(p.fecha_vencimiento) < new Date();
    }
    function diasPara(p) {
      return Math.ceil((new Date(p.fecha_vencimiento) - new Date()) / 86400000);
    }
    function textoVence(p) {
      if (p.estado !== "activo") return "";
      const d = diasPara(p);
      if (d < 0) return `Vencido hace ${-d} ${-d === 1 ? "día" : "días"}`;
      if (d === 0) return "Vence hoy";
      return `Vence en ${d} ${d === 1 ? "día" : "días"}`;
    }
    const tituloDe = (p) => ejemplarIndex.value[p.ejemplar_id]?.titulo || `Ejemplar #${p.ejemplar_id}`;
    const codigoDe = (p) => ejemplarIndex.value[p.ejemplar_id]?.codigo || "";
    const lectorDe = (p) => usuarioIndex.value[p.usuario_id];

    // ---------- Catálogo ----------
    const q = ref("");
    const filtro = ref("todos");
    const filtros = [
      { id: "todos", label: "Todos" },
      { id: "disp", label: "Disponibles" },
      { id: "sin", label: "Sin ejemplares libres" },
    ];
    const librosFiltrados = computed(() => {
      const t = q.value.trim().toLowerCase();
      return libros.value
        .filter((l) => {
          if (t && ![l.titulo, l.autor, l.categoria, l.isbn].some((c) => (c || "").toLowerCase().includes(t))) return false;
          const d = disponibles(l);
          if (filtro.value === "disp") return d > 0;
          if (filtro.value === "sin") return d === 0;
          return true;
        })
        .sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));
    });
    const totalLibres = computed(() => libros.value.reduce((n, l) => n + disponibles(l), 0));

    async function reservar(l) {
      const r = await actuar(() => API.reservar(l.id), `Reservaste "${l.titulo}". Quedaste en la cola.`);
      if (r.ok) cargarLibros();
    }

    async function eliminarLibro(l) {
      if (!confirm(`¿Eliminar "${l.titulo}" del catálogo? Esta acción no se puede deshacer.`)) return;
      const r = await actuar(() => API.eliminarLibro(l.id), "Libro eliminado");
      if (r.ok) cargarLibros();
    }

    // Modal de libro
    const libroModal = reactive({ abierto: false, id: null, isbn: "", titulo: "", autor: "", categoria: "", anio: "" });
    function abrirLibro(l) {
      Object.assign(libroModal, l
        ? { abierto: true, id: l.id, isbn: l.isbn, titulo: l.titulo, autor: l.autor, categoria: l.categoria || "", anio: l.anio_publicacion ?? "" }
        : { abierto: true, id: null, isbn: "", titulo: "", autor: "", categoria: "", anio: "" });
    }
    async function guardarLibro() {
      const base = {
        titulo: libroModal.titulo.trim(),
        autor: libroModal.autor.trim(),
        categoria: libroModal.categoria.trim() || null,
        anio_publicacion: libroModal.anio === "" ? null : Number(libroModal.anio),
      };
      const r = libroModal.id
        ? await actuar(() => API.actualizarLibro(libroModal.id, base), "Cambios guardados")
        : await actuar(() => API.crearLibro({ isbn: libroModal.isbn.trim(), ...base }), "Libro agregado");
      if (r.ok) { libroModal.abierto = false; cargarLibros(); }
    }

    // Modal de ejemplar
    const ejModal = reactive({ abierto: false, libro: null, codigo: "" });
    function abrirEjemplar(l) { Object.assign(ejModal, { abierto: true, libro: l, codigo: "" }); }
    async function guardarEjemplar() {
      const r = await actuar(() => API.agregarEjemplar(ejModal.libro.id, ejModal.codigo.trim()), "Ejemplar agregado");
      if (r.ok) { ejModal.abierto = false; cargarLibros(); }
    }

    // ---------- Préstamos (personal) ----------
    const prestamoForm = reactive({ documento: "", codigo: "" });
    const ultimoPrestamo = ref(null);
    const ultimaDevolucion = ref(null);
    const multaId = ref("");
    const devId = ref("");

    const codigosLibres = computed(() =>
      libros.value.flatMap((l) =>
        l.ejemplares.filter((e) => e.estado === "disponible").map((e) => ({ codigo: e.codigo, titulo: l.titulo }))
      )
    );
    const lectoresActivos = computed(() => usuarios.value.filter((u) => u.rol === "lector" && u.activo));

    async function prestar() {
      const r = await actuar(() => API.prestar(prestamoForm.documento.trim(), prestamoForm.codigo.trim()));
      if (r.ok) {
        ultimoPrestamo.value = r.data;
        toast(`Préstamo #${r.data.id} registrado`);
        prestamoForm.codigo = "";
        await Promise.allSettled([cargarLibros(), cargarActivos()]);
      }
    }

    async function devolver(id) {
      const r = await actuar(() => API.devolver(id));
      if (r.ok) {
        ultimaDevolucion.value = r.data;
        toast(`Devolución del préstamo #${r.data.id} registrada`);
        devId.value = "";
        await Promise.allSettled([cargarLibros(), cargarActivos()]);
      }
    }

    async function pagarMulta(id) {
      const r = await actuar(() => API.pagarMulta(id), "Multa marcada como pagada");
      if (r.ok) {
        multaId.value = "";
        if (ultimaDevolucion.value?.multa?.id === id) ultimaDevolucion.value.multa.pagada = true;
      }
    }

    // ---------- Usuarios ----------
    const filtroUsuarios = ref("");
    const usuariosFiltrados = computed(() => {
      const t = filtroUsuarios.value.trim().toLowerCase();
      return usuarios.value.filter(
        (u) => !t || [u.nombre, u.documento, u.correo].some((c) => c.toLowerCase().includes(t))
      );
    });
    const rolesCreables = computed(() => (esAdmin.value ? ["lector", "bibliotecario", "administrador"] : ["lector"]));

    const usuarioModal = reactive({
      abierto: false, id: null, nombre: "", documento: "", correo: "", contrasena: "", rol: "lector", activo: true,
    });
    function abrirUsuario(u) {
      Object.assign(usuarioModal, u
        ? { abierto: true, id: u.id, nombre: u.nombre, documento: u.documento, correo: u.correo, contrasena: "", rol: u.rol, activo: u.activo }
        : { abierto: true, id: null, nombre: "", documento: "", correo: "", contrasena: "", rol: "lector", activo: true });
    }
    async function guardarUsuario() {
      const m = usuarioModal;
      let r;
      if (m.id) {
        const cambios = { nombre: m.nombre.trim(), correo: m.correo.trim() };
        if (m.contrasena) cambios.contrasena = m.contrasena;
        if (esAdmin.value) cambios.activo = m.activo; // el bibliotecario no puede enviar "activo"
        r = await actuar(() => API.actualizarUsuario(m.id, cambios), "Usuario actualizado");
      } else {
        r = await actuar(
          () => API.crearUsuario({
            nombre: m.nombre.trim(), documento: m.documento.trim(), correo: m.correo.trim(),
            contrasena: m.contrasena, rol: m.rol,
          }),
          "Usuario creado"
        );
      }
      if (r.ok) { m.abierto = false; cargarUsuarios(); }
    }
    function puedeDesactivar(u) {
      return u.activo && u.id !== user.value.id && (esAdmin.value || u.rol !== "administrador");
    }
    async function desactivar(u) {
      if (!confirm(`¿Desactivar a ${u.nombre}? No podrá iniciar sesión.`)) return;
      const r = await actuar(() => API.desactivarUsuario(u.id), "Usuario desactivado");
      if (r.ok) cargarUsuarios();
    }
    async function activar(u) {
      const r = await actuar(() => API.actualizarUsuario(u.id, { activo: true }), "Usuario activado");
      if (r.ok) cargarUsuarios();
    }

    // ---------- Mis préstamos ----------
    const multasPendientes = computed(() =>
      misPrestamos.value.filter((p) => p.multa && !p.multa.pagada).reduce((n, p) => n + p.multa.valor, 0)
    );
    const maxPrestamos = computed(() => Math.max(1, ...masPrestados.value.map((m) => m.total_prestamos)));

    // ---------- Arranque ----------
    function cerrarModales(e) {
      if (e.key === "Escape") libroModal.abierto = ejModal.abierto = usuarioModal.abierto = false;
    }
    onMounted(async () => {
      window.addEventListener("keydown", cerrarModales);
      if (API.token.get()) {
        try { await iniciarSesion(); } catch { API.token.set(null); }
      }
      arrancando.value = false;
    });

    return {
      user, view, arrancando, cargando, busy, toasts, menu, iniciales, esAdmin, esStaff, esLector,
      libros, usuarios, activos, activosOk, misPrestamos, masPrestados, morosos,
      ir, modo, authError, loginForm, regForm, entrar, registrarme, salir,
      fmtFecha, fmtMoneda, rolLabel, spine, disponibles, vencido, textoVence, tituloDe, codigoDe, lectorDe,
      q, filtro, filtros, librosFiltrados, totalLibres, reservar, eliminarLibro,
      libroModal, abrirLibro, guardarLibro, ejModal, abrirEjemplar, guardarEjemplar,
      prestamoForm, ultimoPrestamo, ultimaDevolucion, multaId, devId, codigosLibres, lectoresActivos,
      prestar, devolver, pagarMulta,
      filtroUsuarios, usuariosFiltrados, rolesCreables, usuarioModal, abrirUsuario, guardarUsuario,
      puedeDesactivar, desactivar, activar,
      multasPendientes, maxPrestamos,
    };
  },
}).mount("#app");