package com.taskdle.api;

import com.sun.net.httpserver.*;
import com.taskdle.db.Database;
import com.taskdle.model.*;
import com.taskdle.service.GestorUsuarios;
import com.taskdle.service.PushNotificationService;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;


public class ServidorWeb {

    static GestorUsuarios gestor;
    static ActividadController actividad;
    static final TaskDelta delta = new TaskDelta();
    static PushNotificationService notificaciones;
    static final int PUERTO;
    static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    static {
        String portEnv = System.getenv("PORT");
        PUERTO = (portEnv != null && !portEnv.isBlank()) ? Integer.parseInt(portEnv) : 8080;
    }

    public static void iniciar() throws Exception {
        gestor = new GestorUsuarios();
        notificaciones = new PushNotificationService(gestor);

        HttpServer server = HttpServer.create(new InetSocketAddress(PUERTO), 0);
        server.createContext("/api/login",     UsuariosController::handleLogin);
        server.createContext("/api/registro",  UsuariosController::handleRegistro);
        actividad = new ActividadController(gestor);
        server.createContext("/api/actividad", actividad::handle);
        server.createContext("/api/tareas", ex -> {
            TareasController.handleTareas(ex);
            actividad.afterWrite(ex);
        });
        server.createContext("/api/db-status", ServidorWeb::handleDbStatus);
        server.createContext("/api/grupos",    GruposController::handleGrupos);
        server.createContext("/api/notificaciones", NotificacionesController::handleNotificaciones);
        server.createContext("/health",        ex -> respond(ex, 200, "text/plain", "OK"));
        server.setExecutor(null);
        server.start();

        System.out.println("  ✅ Servidor iniciado en puerto " + PUERTO);
        System.out.println("  ℹ  Presiona Ctrl+C para detener.");
    }



    // ─── Estado de la Base de Datos ──────────────────────────────────────────

    static void handleDbStatus(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;

        boolean available = Database.isAvailable();
        String error = null;
        if (available) {
            try (Connection c = Database.getConnection()) {
                DatabaseMetaData meta = c.getMetaData();
                try (ResultSet rs = meta.getTables(null, null, "usuarios", new String[]{"TABLE"})) {
                    if (!rs.next()) {
                        error = "La tabla 'usuarios' no existe (ejecuta schema.sql en Supabase)";
                    }
                }
            } catch (Exception e) {
                Throwable cause = e.getCause();
                error = e.getMessage() + (cause != null ? " [Causa: " + cause.getClass().getSimpleName() + ": " + cause.getMessage() + "]" : "");
            }
        } else {
            error = "La variable DATABASE_URL no esta configurada en Render";
        }

        String json = "{\"dbConfigurada\":" + available + ",\"error\":" + (error == null ? "null" : "\"" + esc(error) + "\"") + "}";
        respond(ex, 200, "application/json", json);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    static void respond(HttpExchange ex, int code, String ct, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", ct + "; charset=UTF-8");
        ex.sendResponseHeaders(code, bytes.length);
        try (OutputStream os = ex.getResponseBody()) { os.write(bytes); }
    }

    static void corsHeaders(HttpExchange ex) {
        Headers h = ex.getResponseHeaders();
        h.set("Access-Control-Allow-Origin",  "*");
        h.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }

    static boolean preflight(HttpExchange ex) throws IOException {
        if ("OPTIONS".equalsIgnoreCase(ex.getRequestMethod())) {
            corsHeaders(ex);
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return true;
        }
        return false;
    }

    static String readBody(HttpExchange ex) throws IOException {
        try (InputStream is = ex.getRequestBody()) {
            return new String(is.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static final com.google.gson.Gson JSON = new com.google.gson.Gson();
    private static final java.lang.reflect.Type FIELDS =
        new com.google.gson.reflect.TypeToken<Map<String,String>>() {}.getType();

    static Map<String,String> readFields(HttpExchange ex) throws IOException {
        try {
            Map<String,String> fields = JSON.fromJson(readBody(ex), FIELDS);
            return fields == null ? new HashMap<>() : fields;
        } catch (com.google.gson.JsonParseException invalid) {
            return new HashMap<>();
        }
    }

    static Instant parseOptionalInstant(String value) {
        return value == null || value.isBlank() || "null".equals(value) ? null : Instant.parse(value);
    }

    static void validatePlanificacion(Instant inicio, Instant fin) {
        if ((inicio == null) != (fin == null)) {
            throw new IllegalArgumentException("El inicio y el fin son obligatorios juntos");
        }
        if (inicio != null && !fin.isAfter(inicio)) {
            throw new IllegalArgumentException("El fin debe ser posterior al inicio");
        }
    }

    static String queryParam(String query, String key) {
        if (query == null) return null;
        for (String part : query.split("&")) {
            String[] kv = part.split("=", 2);
            if (kv.length == 2 && kv[0].equals(key)) {
                try { return URLDecoder.decode(kv[1], StandardCharsets.UTF_8); }
                catch (Exception e) { return kv[1]; }
            }
        }
        return null;
    }

    static String gruposJson(List<com.taskdle.model.Grupo> grupos) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < grupos.size(); i++) {
            if (i > 0) sb.append(",");
            com.taskdle.model.Grupo g = grupos.get(i);
            sb.append("{\"id\":").append(g.getId())
              .append(",\"nombre\":\"").append(esc(g.getNombre()))
              .append("\",\"propietario\":\"").append(esc(g.getPropietario()))
              .append("\",\"miembros\":[");
            for (int j = 0; j < g.getMiembros().size(); j++) {
                if (j > 0) sb.append(",");
                sb.append("\"").append(esc(g.getMiembros().get(j))).append("\"");
            }
            sb.append("]}");
        }
        return sb.append("]").toString();
    }

    static String tareaJson(Tarea t, String usuario) {
        StringBuilder sb = new StringBuilder("{");
        sb.append("\"id\":").append(t.getId()).append(",");
        sb.append("\"tipo\":\"").append(esc(t.getTipoTarea())).append("\",");
        sb.append("\"titulo\":\"").append(esc(t.getTitulo())).append("\",");
        sb.append("\"descripcion\":\"").append(esc(t.getDescripcion())).append("\",");
        sb.append("\"prioridad\":\"").append(t.getPrioridad()).append("\",");
        sb.append("\"estado\":\"").append(t.getEstado()).append("\",");
        sb.append("\"editable\":").append(usuario.equals(t.getPropietario())).append(",");
        sb.append("\"fechaCreacion\":\"").append(t.getFechaCreacion().format(FMT)).append("\",");
        sb.append("\"infoAdicional\":\"").append(esc(t.getInfoAdicional())).append("\"");
        if (t instanceof TareaConFechaLimite tcfl) {
            sb.append(",\"fechaLimite\":\"").append(tcfl.getFechaLimite()).append("\"");
            sb.append(",\"vencida\":").append(tcfl.estaVencida());
            sb.append(",\"diasRestantes\":").append(tcfl.getDiasRestantes());
        }
        sb.append(",\"inicioProgramado\":").append(jsonInstant(t.getInicioProgramado()));
        sb.append(",\"finProgramado\":").append(jsonInstant(t.getFinProgramado()));
        if (t.getSerieRecurrenteId() != null && t.getFrecuenciaRepeticion() != null) {
            sb.append(",\"recurrenciaSerieId\":").append(t.getSerieRecurrenteId());
            if (t.getIndiceRecurrente() != null) {
                sb.append(",\"recurrenciaIndice\":").append(t.getIndiceRecurrente());
            }
            sb.append(",\"recurrenciaFrecuencia\":\"").append(t.getFrecuenciaRepeticion().name()).append("\"");
            sb.append(",\"recurrenciaActiva\":").append(t.isRepeticionActiva());
            sb.append(",\"recurrenciaPuedeDetener\":").append(usuario.equals(t.getPropietario()));
        }
        sb.append(",\"subtareas\":[");
        List<Subtarea> subs = t.getSubtareas();
        for (int i = 0; i < subs.size(); i++) {
            if (i > 0) sb.append(",");
            Subtarea st = subs.get(i);
            sb.append("{\"id\":").append(st.getId())
              .append(",\"titulo\":\"").append(esc(st.getTitulo()))
              .append("\",\"completada\":").append(st.isCompletada()).append("}");
        }
        sb.append("]");
        return sb.append("}").toString();
    }

    static String esc(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t");
    }

    private static String jsonInstant(Instant instant) {
        return instant == null ? "null" : "\"" + instant + "\"";
    }
}
