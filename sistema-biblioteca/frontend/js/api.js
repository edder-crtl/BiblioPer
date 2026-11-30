// Cliente de la API de BiblioPer.
// Para apuntar a otro servidor, define window.BIBLIOPER_API_URL antes de cargar este archivo.
(function () {
  const API_URL = (window.BIBLIOPER_API_URL || "http://localhost:8000").replace(/\/$/, "");
  const TOKEN_KEY = "biblioper_token";

  const token = {
    get() {
      try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
    },
    set(valor) {
      try {
        if (valor) localStorage.setItem(TOKEN_KEY, valor);
        else localStorage.removeItem(TOKEN_KEY);
      } catch { /* sin almacenamiento: la sesión dura lo que dure la página */ }
    },
  };

  class ApiError extends Error {
    constructor(status, message) {
      super(message);
      this.status = status;
    }
  }

  let alExpirar = () => {};

  async function request(path, { method = "GET", body, form, auth = true } = {}) {
    const headers = {};
    let payload;
    if (form) {
      payload = new URLSearchParams(form);
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const t = token.get();
    if (auth && t) headers.Authorization = `Bearer ${t}`;

    let res;
    try {
      res = await fetch(API_URL + path, { method, headers, body: payload });
    } catch {
      throw new ApiError(0, "No se pudo conectar con el servidor. Revisa que la API esté encendida.");
    }
    if (res.status === 204) return null;

    let data = null;
    try { data = await res.json(); } catch { /* respuesta sin JSON */ }

    if (!res.ok) {
      let msg = "Ocurrió un error inesperado";
      if (data && typeof data.detail === "string") msg = data.detail;
      else if (data && Array.isArray(data.detail)) {
        msg = data.detail
          .map((d) => `${(d.loc || []).slice(1).join(".")}: ${d.msg}`)
          .join(" · ");
      }
      if (res.status === 401 && auth && t) alExpirar();
      throw new ApiError(res.status, msg);
    }
    return data;
  }

  window.API = {
    url: API_URL,
    token,
    ApiError,
    onUnauthorized(fn) { alExpirar = fn; },

    // Autenticación
    login: (documento, contrasena) =>
      request("/login", { method: "POST", form: { username: documento, password: contrasena }, auth: false }),
    registro: (datos) => request("/registro", { method: "POST", body: datos, auth: false }),
    me: () => request("/usuarios/me"),

    // Usuarios
    usuarios: () => request("/usuarios"),
    crearUsuario: (datos) => request("/usuarios", { method: "POST", body: datos }),
    actualizarUsuario: (id, datos) => request(`/usuarios/${id}`, { method: "PUT", body: datos }),
    desactivarUsuario: (id) => request(`/usuarios/${id}`, { method: "DELETE" }),

    // Libros y ejemplares
    libros: (q) => request("/libros" + (q ? `?q=${encodeURIComponent(q)}` : "")),
    crearLibro: (datos) => request("/libros", { method: "POST", body: datos }),
    actualizarLibro: (id, datos) => request(`/libros/${id}`, { method: "PUT", body: datos }),
    eliminarLibro: (id) => request(`/libros/${id}`, { method: "DELETE" }),
    agregarEjemplar: (libroId, codigo) =>
      request(`/libros/${libroId}/ejemplares`, { method: "POST", body: { codigo } }),

    // Préstamos, devoluciones y multas
    prestar: (documento, codigo_ejemplar) =>
      request("/prestamos", { method: "POST", body: { documento, codigo_ejemplar } }),
    devolver: (id) => request(`/prestamos/${id}/devolucion`, { method: "PUT" }),
    misPrestamos: () => request("/prestamos/mis"),
    pagarMulta: (id) => request(`/multas/${id}/pagar`, { method: "PUT" }),

    // Reservas
    reservar: (libro_id) => request("/reservas", { method: "POST", body: { libro_id } }),

    // Reportes (administrador)
    repActivos: () => request("/reportes/prestamos-activos"),
    repMasPrestados: () => request("/reportes/mas-prestados"),
    repMorosos: () => request("/reportes/morosos"),
  };
})();