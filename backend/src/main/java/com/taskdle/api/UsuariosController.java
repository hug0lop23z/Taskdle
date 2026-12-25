package com.taskdle.api;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import com.taskdle.model.Usuario;
import static com.taskdle.api.ServidorWeb.*;

final class UsuariosController {
    static void handleLogin(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;
        if (!"POST".equals(ex.getRequestMethod())) { respond(ex, 405, "application/json", "{\"ok\":false}"); return; }

        var body = readFields(ex);
        String usuario  = body.get("usuario");
        String password = body.get("password");


        Usuario u = usuario == null || password == null ? null : gestor.autenticar(usuario, password);
        if (u != null) {
            respond(ex, 200, "application/json", actividad.login(usuario));
        } else {
            respond(ex, 200, "application/json", "{\"ok\":false,\"mensaje\":\"Usuario o contraseña incorrectos\"}");
        }
    }

    // ─── Registro ────────────────────────────────────────────────────────────

    static void handleRegistro(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;
        if (!"POST".equals(ex.getRequestMethod())) { respond(ex, 405, "application/json", "{\"ok\":false}"); return; }

        var body = readFields(ex);
        String usuario  = body.get("usuario");
        String password = body.get("password");

        int res = gestor.registrarUsuario(usuario, password);
        if (res == 0) {
            respond(ex, 200, "application/json", actividad.login(usuario));
        } else if (res == 1) {
            respond(ex, 200, "application/json", "{\"ok\":false,\"mensaje\":\"Completa los campos (mín. 3 caracteres para usuario y 4 para contraseña)\"}");
        } else if (res == 2) {
            respond(ex, 200, "application/json", "{\"ok\":false,\"mensaje\":\"El usuario ya existe. Elige otro nombre\"}");
        } else {
            respond(ex, 200, "application/json", "{\"ok\":false,\"mensaje\":\"Error de conexion con la base de datos (verifica DATABASE_URL en Render y que ejecutaste schema.sql en Supabase)\"}");
        }
    }
}
