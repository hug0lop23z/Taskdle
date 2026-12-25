package com.taskdle.api;

import com.google.gson.Gson;
import com.sun.net.httpserver.HttpExchange;
import com.taskdle.db.Database;
import com.taskdle.service.GestorUsuarios;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;

import static com.taskdle.api.ServidorWeb.*;

/** Sesiones para la actividad compartida y la papelera. */
final class ActividadController {
    private static final Gson JSON = new Gson();
    private record Session(String user, Instant expires) {}
    record Event(String autor, String tipo, String contenido, String creado) {}
    private record Input(String tipo, String contenido) {}
    private final Map<String,Session> sessions = new HashMap<>();
    private final Map<Integer,List<Event>> memory = new HashMap<>();
    private final GestorUsuarios users;

    ActividadController(GestorUsuarios users) { this.users = users; }

    String login(String user) {
        Instant now = Instant.now();
        sessions.values().removeIf(s -> !s.expires().isAfter(now));
        String token = UUID.randomUUID().toString();
        sessions.put("Bearer " + token, new Session(user, now.plusSeconds(86400)));
        return JSON.toJson(Map.of("ok", true, "usuario", user, "token", token));
    }

    private String user(HttpExchange ex) {
        Session s = sessions.get(ex.getRequestHeaders().getFirst("Authorization"));
        return s != null && s.expires().isAfter(Instant.now()) ? s.user() : null;
    }

    private void send(HttpExchange ex, int code, Object data) throws IOException {
        respond(ex, code, "application/json", JSON.toJson(data));
    }

    void handle(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;
        String u = user(ex);
        if (u == null) { send(ex,401,false); return; }
        String method = ex.getRequestMethod();
        String path = ex.getRequestURI().getPath();
        try {
            if (path.equals("/api/actividad/papelera") && method.equals("GET")) {
                send(ex,200,users.listarPapelera(u));
                return;
            }
            int id = Integer.parseInt(path.substring("/api/actividad/".length()));
            if (method.equals("PUT")) {
                boolean ok = users.restaurar(id,u);
                if (ok) audit(id,u,"Restaurada");
                send(ex,ok ? 200 : 404,ok);
                return;
            }
            if (users.buscarTarea(id,u)==null) { send(ex,404,false); return; }
            if (method.equals("GET")) {
                send(ex,200,list(id));
                return;
            }
            if (!method.equals("POST")) { send(ex,405,false); return; }
            byte[] data = ex.getRequestBody().readNBytes(360001);
            if (data.length>360000) { send(ex,413,false); return; }
            Input input = JSON.fromJson(new String(data, StandardCharsets.UTF_8), Input.class);
            if (input == null || input.contenido()==null || input.contenido().isBlank()
                || !("comentario".equals(input.tipo()) && input.contenido().length()<=2000
                    || "adjunto".equals(input.tipo()) && input.contenido().matches("[^\\r\\n]{1,255}\\n[A-Za-z0-9+/]{1,350000}={0,2}"))) {
                send(ex,400,false);
                return;
            }
            append(id,u,input.tipo(),input.contenido());
            send(ex,201,true);
        } catch (SQLException e) {
            send(ex,503,false);
        } catch (RuntimeException e) {
            send(ex,400,false);
        }
    }

    void audit(int id,String u,String action) {
        try { append(id,u,"historial",action); }
        catch (SQLException e) { System.err.println("No se pudo guardar la actividad de " + id); }
    }

    void record(HttpExchange ex,int id,String actor,String action) {
        if (actor!=null && actor.equals(user(ex))) audit(id,actor,action);
    }

    void afterWrite(HttpExchange ex) {
        String u = user(ex);
        if (u==null || ex.getResponseCode()!=200 || !Set.of("PUT","POST").contains(ex.getRequestMethod())) return;
        String[] parts = ex.getRequestURI().getPath().split("/");
        if (parts.length<4 || !parts[3].matches("[0-9]{1,9}")) return;
        int id = Integer.parseInt(parts[3]);
        if (users.buscarTarea(id,u)!=null) audit(id,u,parts.length==4 ? "Tarea editada" : "Cambio en " + parts[4]);
    }

    private void append(int id,String u,String type,String body) throws SQLException {
        if (!Database.isAvailable()) {
            memory.computeIfAbsent(id,k -> new ArrayList<>()).add(0,new Event(u,type,body,Instant.now().toString()));
            return;
        }
        try (var c=Database.getConnection();
             var q=c.prepareStatement("INSERT INTO tarea_eventos(tarea_id,autor,tipo,contenido) VALUES(?,?,?,?)")) {
            q.setInt(1,id);
            q.setString(2,u);
            q.setString(3,type);
            q.setString(4,body);
            q.executeUpdate();
        }
    }

    private List<Event> list(int id) throws SQLException {
        if (!Database.isAvailable()) return memory.getOrDefault(id,List.of());
        List<Event> result=new ArrayList<>();
        try (var c=Database.getConnection();
             var q=c.prepareStatement("SELECT autor,tipo,contenido,creado FROM tarea_eventos WHERE tarea_id=? ORDER BY id DESC LIMIT 100")) {
            q.setInt(1,id);
            try (var r=q.executeQuery()) {
                while (r.next()) result.add(new Event(r.getString(1),r.getString(2),r.getString(3),r.getTimestamp(4).toInstant().toString()));
            }
        }
        return result;
    }
}
