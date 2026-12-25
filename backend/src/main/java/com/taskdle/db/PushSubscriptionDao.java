package com.taskdle.db;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

public class PushSubscriptionDao {

    public record Reminder(long subscriptionId, String usuario, String endpoint, String p256dh,
                          String auth, int tareaId, String titulo, String tipo, Instant programadoEn) {}

    public boolean guardar(String usuario, String endpoint, String p256dh, String auth) throws SQLException {
        String sql = "INSERT INTO push_subscriptions(usuario, endpoint, p256dh, auth) VALUES(?,?,?,?) " +
            "ON CONFLICT(endpoint) DO UPDATE SET usuario=EXCLUDED.usuario, p256dh=EXCLUDED.p256dh, " +
            "auth=EXCLUDED.auth, actualizado_en=NOW()";
        try (Connection c = Database.getConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, usuario);
            ps.setString(2, endpoint);
            ps.setString(3, p256dh);
            ps.setString(4, auth);
            return ps.executeUpdate() == 1;
        }
    }

    public boolean existe(String usuario, String endpoint) throws SQLException {
        try (Connection c = Database.getConnection();
             PreparedStatement ps = c.prepareStatement(
                 "SELECT 1 FROM push_subscriptions WHERE usuario=? AND endpoint=?")) {
            ps.setString(1, usuario);
            ps.setString(2, endpoint);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        }
    }

    public boolean eliminar(String usuario, String endpoint) throws SQLException {
        try (Connection c = Database.getConnection();
             PreparedStatement ps = c.prepareStatement(
                 "DELETE FROM push_subscriptions WHERE usuario=? AND endpoint=?")) {
            ps.setString(1, usuario);
            ps.setString(2, endpoint);
            return ps.executeUpdate() > 0;
        }
    }

    public void eliminarPorEndpoint(String endpoint) throws SQLException {
        try (Connection c = Database.getConnection();
             PreparedStatement ps = c.prepareStatement("DELETE FROM push_subscriptions WHERE endpoint=?")) {
            ps.setString(1, endpoint);
            ps.executeUpdate();
        }
    }

    public List<Reminder> buscarRecordatorios(Instant desde, Instant hasta) throws SQLException {
        String sql = """
            SELECT ps.id, ps.usuario, ps.endpoint, ps.p256dh, ps.auth,
                   t.id AS tarea_id, t.titulo, 'planned' AS tipo, t.inicio_planificado AS programado_en
            FROM tareas t
            JOIN push_subscriptions ps
              ON ps.usuario = t.dueno OR EXISTS (
                  SELECT 1 FROM tareas_compartidas tc
                  WHERE tc.tarea_id = t.id AND tc.usuario = ps.usuario
              )
            WHERE t.deleted_at IS NULL AND t.estado <> 'COMPLETADA' AND t.inicio_planificado >= ? AND t.inicio_planificado < ?
            UNION ALL
            SELECT ps.id, ps.usuario, ps.endpoint, ps.p256dh, ps.auth,
                   t.id AS tarea_id, t.titulo, 'deadline' AS tipo, t.fecha_limite AS programado_en
            FROM tareas t
            JOIN push_subscriptions ps
              ON ps.usuario = t.dueno OR EXISTS (
                  SELECT 1 FROM tareas_compartidas tc
                  WHERE tc.tarea_id = t.id AND tc.usuario = ps.usuario
              )
            WHERE t.deleted_at IS NULL AND t.estado <> 'COMPLETADA' AND t.fecha_limite >= ? AND t.fecha_limite < ?
              AND (t.inicio_planificado IS NULL OR t.fecha_limite <> t.inicio_planificado)
            ORDER BY programado_en
            """;
        List<Reminder> reminders = new ArrayList<>();
        try (Connection c = Database.getConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setTimestamp(1, Timestamp.from(desde));
            ps.setTimestamp(2, Timestamp.from(hasta));
            ps.setTimestamp(3, Timestamp.from(desde));
            ps.setTimestamp(4, Timestamp.from(hasta));
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    reminders.add(new Reminder(
                        rs.getLong("id"),
                        rs.getString("usuario"),
                        rs.getString("endpoint"),
                        rs.getString("p256dh"),
                        rs.getString("auth"),
                        rs.getInt("tarea_id"),
                        rs.getString("titulo"),
                        rs.getString("tipo"),
                        rs.getObject("programado_en", java.time.OffsetDateTime.class).toInstant()
                    ));
                }
            }
        }
        return reminders;
    }

    public boolean reclamar(Reminder reminder) throws SQLException {
        String sql = "INSERT INTO push_reminder_deliveries(subscription_id, tarea_id, tipo, programado_en) " +
            "VALUES(?,?,?,?) ON CONFLICT DO NOTHING";
        try (Connection c = Database.getConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setLong(1, reminder.subscriptionId());
            ps.setInt(2, reminder.tareaId());
            ps.setString(3, reminder.tipo());
            ps.setTimestamp(4, Timestamp.from(reminder.programadoEn()));
            return ps.executeUpdate() == 1;
        }
    }

    public void liberar(Reminder reminder) throws SQLException {
        try (Connection c = Database.getConnection();
             PreparedStatement ps = c.prepareStatement(
                 "DELETE FROM push_reminder_deliveries WHERE subscription_id=? AND tarea_id=? AND tipo=? AND programado_en=?")) {
            ps.setLong(1, reminder.subscriptionId());
            ps.setInt(2, reminder.tareaId());
            ps.setString(3, reminder.tipo());
            ps.setTimestamp(4, Timestamp.from(reminder.programadoEn()));
            ps.executeUpdate();
        }
    }

    public void eliminar(long subscriptionId) throws SQLException {
        try (Connection c = Database.getConnection();
             PreparedStatement ps = c.prepareStatement("DELETE FROM push_subscriptions WHERE id=?")) {
            ps.setLong(1, subscriptionId);
            ps.executeUpdate();
        }
    }
}
