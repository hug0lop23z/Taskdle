package com.taskdle.api;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.util.regex.*;
import static com.taskdle.api.ServidorWeb.*;

final class GruposController {
    static void handleGrupos(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;

        String path = ex.getRequestURI().getPath();
        String method = ex.getRequestMethod();
        String query = ex.getRequestURI().getQuery();

        if ("GET".equals(method) && "/api/grupos".equals(path)) {
            String usuario = queryParam(query, "usuario");
            if (usuario == null) { respond(ex, 400, "application/json", "[]"); return; }
            respond(ex, 200, "application/json", gruposJson(gestor.getGrupos(usuario)));
            return;
        }

        if ("POST".equals(method) && "/api/grupos".equals(path)) {
            var body = readFields(ex);
            String propietario = body.get("usuario");
            String nombre = body.get("nombre");
            int id = gestor.crearGrupo(propietario, nombre);
            if (id > 0) respond(ex, 200, "application/json", "{\"ok\":true,\"id\":" + id + "}");
            else if (id == -2) respond(ex, 409, "application/json", "{\"ok\":false,\"mensaje\":\"Ya existe un grupo con ese nombre\"}");
            else respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Datos inválidos\"}");
            return;
        }

        Matcher mMiembro = Pattern.compile("/api/grupos/(\\d+)/miembros").matcher(path);
        if (mMiembro.matches()) {
            int grupoId = Integer.parseInt(mMiembro.group(1));
            var body = readFields(ex);
            String propietario = body.get("usuario");
            String miembro = body.get("miembro");
            if ("POST".equals(method)) {
                boolean ok = gestor.agregarMiembroGrupo(grupoId, propietario, miembro);
                respond(ex, ok ? 200 : 400, "application/json", ok
                    ? "{\"ok\":true}" : "{\"ok\":false,\"mensaje\":\"Grupo o usuario no válido\"}");
            } else if ("DELETE".equals(method)) {
                boolean ok = gestor.quitarMiembroGrupo(grupoId, propietario, miembro);
                respond(ex, ok ? 200 : 400, "application/json", ok
                    ? "{\"ok\":true}" : "{\"ok\":false,\"mensaje\":\"No se pudo quitar al miembro\"}");
            } else {
                respond(ex, 405, "application/json", "{\"ok\":false}");
            }
            return;
        }

        Matcher mGrupo = Pattern.compile("/api/grupos/(\\d+)").matcher(path);
        if ("DELETE".equals(method) && mGrupo.matches()) {
            int grupoId = Integer.parseInt(mGrupo.group(1));
            String usuario = queryParam(query, "usuario");
            boolean ok = gestor.eliminarGrupo(grupoId, usuario);
            respond(ex, ok ? 200 : 400, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
            return;
        }

        Matcher mShare = Pattern.compile("/api/grupos/(\\d+)/tareas/(\\d+)").matcher(path);
        if ("POST".equals(method) && mShare.matches()) {
            int grupoId = Integer.parseInt(mShare.group(1));
            int tareaId = Integer.parseInt(mShare.group(2));
            var body = readFields(ex);
            String propietario = body.get("usuario");
            boolean ok = gestor.compartirTareaGrupo(grupoId, tareaId, propietario);
            respond(ex, ok ? 200 : 400, "application/json",
                ok ? "{\"ok\":true}" : "{\"ok\":false,\"mensaje\":\"No tienes permiso para compartir esta tarea con ese grupo\"}");
            return;
        }

        respond(ex, 404, "application/json", "{\"error\":\"ruta desconocida\"}");
    }
}
