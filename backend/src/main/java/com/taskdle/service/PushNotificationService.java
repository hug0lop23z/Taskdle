package com.taskdle.service;

import com.taskdle.db.Database;
import com.taskdle.db.PushSubscriptionDao;
import com.taskdle.db.PushSubscriptionDao.Reminder;
import com.taskdle.model.Estado;
import com.taskdle.model.Tarea;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import nl.martijndwars.webpush.Utils;
import org.apache.http.HttpResponse;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

import java.net.URI;
import java.security.Security;
import java.sql.SQLException;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

public class PushNotificationService {
    private record MemorySubscription(long id, String usuario, String endpoint, String p256dh, String auth) {}

    private static final long REMINDER_WINDOW_SECONDS = 90;
    private static final long REMINDER_CHECK_INTERVAL_SECONDS = 5;
    private static final ConcurrentHashMap<String, MemorySubscription> memorySubscriptions = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Long> memoryDeliveries = new ConcurrentHashMap<>();
    private static final AtomicLong memorySubscriptionIds = new AtomicLong();

    private final GestorUsuarios gestor;
    private final PushSubscriptionDao dao = new PushSubscriptionDao();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "taskdle-push-reminders");
        thread.setDaemon(true);
        return thread;
    });
    private final AtomicBoolean dispatching = new AtomicBoolean();
    private final PushService pushService;
    private final String publicKey;

    public PushNotificationService(GestorUsuarios gestor) {
        this.gestor = gestor;
        publicKey = System.getenv("VAPID_PUBLIC_KEY");
        String privateKey = System.getenv("VAPID_PRIVATE_KEY");
        String subject = System.getenv("VAPID_SUBJECT");

        PushService configuredService = null;
        if (publicKey != null && !publicKey.isBlank() && privateKey != null && !privateKey.isBlank()
                && subject != null && !subject.isBlank()) {
            try {
                Security.addProvider(new BouncyCastleProvider());
                configuredService = new PushService(publicKey, privateKey, subject);
                scheduler.scheduleWithFixedDelay(
                    this::dispatchSafely, 1, REMINDER_CHECK_INTERVAL_SECONDS, TimeUnit.SECONDS
                );
                System.out.println("  ✅ Notificaciones push habilitadas.");
            } catch (Exception e) {
                System.err.println("[PushNotificationService] No se pudieron cargar las claves VAPID: " + e.getMessage());
            }
        } else {
            System.out.println("  ℹ Notificaciones push deshabilitadas: configura VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT.");
        }
        pushService = configuredService;
    }

    public boolean isEnabled() {
        return pushService != null;
    }

    public String getPublicKey() {
        return isEnabled() ? publicKey : null;
    }

    public boolean guardarSuscripcion(String usuario, String endpoint, String p256dh, String auth) throws SQLException {
        if (!isEnabled() || usuario == null || endpoint == null || p256dh == null || auth == null) return false;
        if (endpoint.length() > 2048 || p256dh.length() > 256 || auth.length() > 128
                || !validarClaves(p256dh, auth)) return false;
        if (Database.isAvailable()) return dao.guardar(usuario, endpoint, p256dh, auth);
        memorySubscriptions.put(endpoint, new MemorySubscription(
            memorySubscriptionIds.incrementAndGet(), usuario, endpoint, p256dh, auth
        ));
        return true;
    }

    public boolean existeSuscripcion(String usuario, String endpoint) throws SQLException {
        if (usuario == null || endpoint == null) return false;
        if (Database.isAvailable()) return dao.existe(usuario, endpoint);
        MemorySubscription subscription = memorySubscriptions.get(endpoint);
        return subscription != null && subscription.usuario().equals(usuario);
    }

    public boolean eliminarSuscripcion(String usuario, String endpoint) throws SQLException {
        if (usuario == null || endpoint == null) return false;
        if (Database.isAvailable()) return dao.eliminar(usuario, endpoint);
        MemorySubscription subscription = memorySubscriptions.get(endpoint);
        if (subscription == null || !subscription.usuario().equals(usuario)) return false;
        memorySubscriptions.remove(endpoint, subscription);
        return true;
    }

    public static boolean esEndpointPushPermitido(String endpoint) {
        try {
            URI uri = URI.create(endpoint);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null
                    || (uri.getPort() != -1 && uri.getPort() != 443)
                    || uri.getUserInfo() != null || uri.getFragment() != null) return false;
            host = host.toLowerCase(java.util.Locale.ROOT);
            return host.equals("fcm.googleapis.com")
                || host.endsWith(".fcm.googleapis.com")
                || host.equals("push.services.mozilla.com")
                || host.endsWith(".push.services.mozilla.com")
                || host.equals("web.push.apple.com")
                || host.endsWith(".push.apple.com")
                || host.endsWith(".notify.windows.com");
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static boolean validarClaves(String p256dh, String auth) {
        try {
            byte[] publicKey = java.util.Base64.getUrlDecoder().decode(p256dh);
            byte[] authSecret = java.util.Base64.getUrlDecoder().decode(auth);
            if (publicKey.length != 65 || publicKey[0] != 4 || authSecret.length != 16) return false;
            Utils.loadPublicKey(p256dh);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void dispatchSafely() {
        if (!isEnabled() || !dispatching.compareAndSet(false, true)) return;
        try {
            Instant hasta = Instant.now().plusSeconds(2);
            Instant desde = hasta.minusSeconds(REMINDER_WINDOW_SECONDS);
            if (Database.isAvailable()) {
                dispatchDatabaseReminders(desde, hasta);
            } else {
                dispatchMemoryReminders(desde, hasta);
            }
        } catch (Exception e) {
            System.err.println("[PushNotificationService] Error al buscar recordatorios: " + e.getMessage());
        } finally {
            dispatching.set(false);
        }
    }

    private void dispatchDatabaseReminders(Instant desde, Instant hasta) throws Exception {
        for (Reminder reminder : dao.buscarRecordatorios(desde, hasta)) {
            try {
                if (!dao.reclamar(reminder)) continue;
                if (!enviar(reminder.endpoint(), reminder.p256dh(), reminder.auth(),
                        reminder.tareaId(), reminder.titulo(), reminder.tipo())) {
                    dao.liberar(reminder);
                }
            } catch (Exception e) {
                System.err.println("[PushNotificationService] No se pudo enviar recordatorio de tarea "
                    + reminder.tareaId() + ": " + e.getMessage());
                dao.liberar(reminder);
            }
        }
    }

    private void dispatchMemoryReminders(Instant desde, Instant hasta) {
        long cleanupThreshold = Instant.now().minusSeconds(TimeUnit.DAYS.toSeconds(1)).toEpochMilli();
        memoryDeliveries.entrySet().removeIf(entry -> entry.getValue() < cleanupThreshold);
        for (MemorySubscription subscription : memorySubscriptions.values()) {
            for (Tarea tarea : gestor.getTareas(subscription.usuario())) {
                if (tarea.getEstado() == Estado.COMPLETADA) continue;
                Instant inicio = tarea.getInicioProgramado();
                Instant fechaLimite = tarea.getFechaLimite();
                enviarSiCorresponde(subscription, tarea, "planned", inicio, desde, hasta);
                if (!java.util.Objects.equals(inicio, fechaLimite)) {
                    enviarSiCorresponde(subscription, tarea, "deadline", fechaLimite, desde, hasta);
                }
            }
        }
    }

    private void enviarSiCorresponde(MemorySubscription subscription, Tarea tarea, String tipo,
                                     Instant fecha, Instant desde, Instant hasta) {
        if (fecha == null || fecha.isBefore(desde) || !fecha.isBefore(hasta)) return;
        String key = subscription.id() + ":" + tarea.getId() + ":" + tipo + ":" + fecha;
        long scheduledAt = fecha.toEpochMilli();
        if (memoryDeliveries.putIfAbsent(key, scheduledAt) != null) return;
        if (!enviar(subscription.endpoint(), subscription.p256dh(), subscription.auth(),
                tarea.getId(), tarea.getTitulo(), tipo)) {
            memoryDeliveries.remove(key, scheduledAt);
        }
    }

    private boolean enviar(String endpoint, String p256dh, String auth, int tareaId, String titulo, String tipo) {
        try {
            String title = "planned".equals(tipo) ? "Empieza una tarea" : "Tarea con fecha límite";
            String body = ("planned".equals(tipo) ? "Empieza ahora: " : "Vence ahora: ") + titulo;
            String payload = "{\"title\":\"" + jsonEscape(title) + "\",\"body\":\""
                + jsonEscape(body) + "\",\"url\":\"./index.html\",\"taskId\":" + tareaId + "}";
            Notification notification = new Notification(
                endpoint, p256dh, auth, payload.getBytes(java.nio.charset.StandardCharsets.UTF_8), 3600
            );
            HttpResponse response = pushService.send(notification);
            int status = response.getStatusLine().getStatusCode();
            if (status == 404 || status == 410) {
                eliminarEndpointCaducado(endpoint);
                return true;
            }
            if (status < 200 || status >= 300) {
                System.err.println("[PushNotificationService] El servicio push respondió HTTP " + status + ".");
                return false;
            }
            return true;
        } catch (Exception e) {
            System.err.println("[PushNotificationService] Falló el envío push: " + e.getMessage());
            return false;
        }
    }

    private void eliminarEndpointCaducado(String endpoint) {
        if (Database.isAvailable()) {
            try {
                dao.eliminarPorEndpoint(endpoint);
            } catch (Exception e) {
                System.err.println("[PushNotificationService] No se pudo limpiar una suscripción caducada: " + e.getMessage());
            }
        } else {
            memorySubscriptions.remove(endpoint);
        }
    }

    private static String jsonEscape(String value) {
        StringBuilder escaped = new StringBuilder(value.length() + 16);
        for (int i = 0; i < value.length(); i++) {
            char character = value.charAt(i);
            switch (character) {
                case '"' -> escaped.append("\\\"");
                case '\\' -> escaped.append("\\\\");
                case '\n' -> escaped.append("\\n");
                case '\r' -> escaped.append("\\r");
                case '\t' -> escaped.append("\\t");
                default -> {
                    if (character < 0x20) escaped.append(String.format("\\u%04x", (int) character));
                    else escaped.append(character);
                }
            }
        }
        return escaped.toString();
    }
}
