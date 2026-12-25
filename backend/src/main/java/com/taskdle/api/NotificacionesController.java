package com.taskdle.api;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.sql.SQLException;
import com.taskdle.service.PushNotificationService;
import static com.taskdle.api.ServidorWeb.*;

final class NotificacionesController {
    static void handleNotificaciones(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;

        String path = ex.getRequestURI().getPath();
        String method = ex.getRequestMethod();
        String query = ex.getRequestURI().getQuery();

        if ("GET".equals(method) && "/api/notificaciones/config".equals(path)) {
            String publicKey = notificaciones.getPublicKey();
            respond(ex, 200, "application/json", "{\"enabled\":" + notificaciones.isEnabled()
                + ",\"publicKey\":" + (publicKey == null ? "null" : "\"" + esc(publicKey) + "\"") + "}");
            return;
        }

        if ("GET".equals(method) && "/api/notificaciones/estado".equals(path)) {
            String usuario = queryParam(query, "usuario");
            String endpoint = queryParam(query, "endpoint");
            if (usuario == null || endpoint == null || gestor.getUsuario(usuario) == null
                    || !PushNotificationService.esEndpointPushPermitido(endpoint)) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Usuario o dispositivo inválido\"}");
                return;
            }
            try {
                respond(ex, 200, "application/json", "{\"enabled\":" + notificaciones.isEnabled()
                    + ",\"subscribed\":" + notificaciones.existeSuscripcion(usuario, endpoint) + "}");
            } catch (SQLException e) {
                System.err.println("[ServidorWeb] No se pudo consultar la suscripción push: " + e.getMessage());
                respond(ex, 503, "application/json", "{\"ok\":false,\"mensaje\":\"No se pudo consultar el dispositivo\"}");
            }
            return;
        }

        if ("/api/notificaciones/suscripciones".equals(path)
                && ("POST".equals(method) || "DELETE".equals(method))) {
            var body = readFields(ex);
            String usuario = body.get("usuario");
            String endpoint = body.get("endpoint");
            if (usuario == null || endpoint == null || gestor.getUsuario(usuario) == null
                    || !PushNotificationService.esEndpointPushPermitido(endpoint)) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Usuario o dispositivo inválido\"}");
                return;
            }

            if ("DELETE".equals(method)) {
                try {
                    notificaciones.eliminarSuscripcion(usuario, endpoint);
                    respond(ex, 200, "application/json", "{\"ok\":true}");
                } catch (SQLException e) {
                    System.err.println("[ServidorWeb] No se pudo eliminar la suscripción push: " + e.getMessage());
                    respond(ex, 503, "application/json", "{\"ok\":false,\"mensaje\":\"No se pudo desactivar este dispositivo\"}");
                }
                return;
            }

            String p256dh = body.get("p256dh");
            String auth = body.get("auth");
            if (!notificaciones.isEnabled()) {
                respond(ex, 503, "application/json", "{\"ok\":false,\"mensaje\":\"Las notificaciones push no están configuradas en el servidor\"}");
                return;
            }
            try {
                if (!notificaciones.guardarSuscripcion(usuario, endpoint, p256dh, auth)) {
                    respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"La suscripción push no es válida\"}");
                    return;
                }
            } catch (SQLException e) {
                System.err.println("[ServidorWeb] No se pudo guardar la suscripción push: " + e.getMessage());
                respond(ex, 503, "application/json", "{\"ok\":false,\"mensaje\":\"No se pudo guardar el dispositivo\"}");
                return;
            }
            respond(ex, 200, "application/json", "{\"ok\":true}");
            return;
        }

        respond(ex, 404, "application/json", "{\"error\":\"ruta desconocida\"}");
    }
}
