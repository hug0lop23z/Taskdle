package com.taskdle.api;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import com.taskdle.model.*;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import static com.taskdle.api.ServidorWeb.*;

final class TareasController {
    static void handleTareas(HttpExchange ex) throws IOException {
        corsHeaders(ex);
        if (preflight(ex)) return;

        String path   = ex.getRequestURI().getPath();
        String method = ex.getRequestMethod();
        String query  = ex.getRequestURI().getQuery();

        // GET /api/tareas?usuario=X
        if ("GET".equals(method) && "/api/tareas".equals(path)) {
            String nombre = queryParam(query, "usuario");
            if (nombre == null) { respond(ex, 400, "application/json", "[]"); return; }

            StringBuilder sb = new StringBuilder("[");
            List<Tarea> tareas;
            try {
                tareas = gestor.getTareas(nombre);
            } catch (IllegalStateException unavailable) {
                respond(ex,503,"application/json","{}");
                return;
            }
            String cursor = queryParam(query,"cursor");
            if (cursor != null) {
                Map<Integer,String> rows = new LinkedHashMap<>();
                for (Tarea t : tareas) rows.put(t.getId(),tareaJson(t,nombre));
                respond(ex,200,"application/json",delta.diff(nombre,cursor,rows));
                return;
            }
            for (int i = 0; i < tareas.size(); i++) {
                if (i > 0) sb.append(",");
                sb.append(tareaJson(tareas.get(i), nombre));
            }
            respond(ex, 200, "application/json", sb.append("]").toString());
            return;
        }

        // POST /api/tareas
        if ("POST".equals(method) && "/api/tareas".equals(path)) {
            var body = readFields(ex);
            String nombre      = body.get("usuario");
            String tipo        = body.get("tipo");
            String titulo      = body.get("titulo");
            String descripcion = body.get("descripcion");
            String prioStr     = body.get("prioridad");
            String subtareasStr = body.get("subtareas");
            String compartirCon = body.get("compartirCon");
            String frecuenciaStr = body.get("frecuenciaRepeticion");
            String zonaStr = body.get("zonaHoraria");
            Instant inicioProgramado;
            Instant finProgramado;
            try {
                inicioProgramado = parseOptionalInstant(body.get("inicioProgramado"));
                finProgramado = parseOptionalInstant(body.get("finProgramado"));
                validatePlanificacion(inicioProgramado, finProgramado);
            } catch (RuntimeException e) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"El inicio y el fin del bloque deben ser válidos y el fin posterior al inicio\"}");
                return;
            }

            if (nombre == null || titulo == null || titulo.isBlank()) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Datos inválidos\"}");
                return;
            }

            Prioridad prio = Prioridad.fromString(prioStr);
            FrecuenciaRepeticion frecuencia = null;
            ZoneId zonaHoraria = null;
            if (frecuenciaStr != null && !frecuenciaStr.isBlank()) {
                try {
                    if (!"FECHA".equals(tipo)) throw new IllegalArgumentException("La repetición requiere fecha límite");
                    frecuencia = FrecuenciaRepeticion.fromString(frecuenciaStr);
                    if (zonaStr == null || zonaStr.isBlank()) throw new IllegalArgumentException("Falta la zona horaria");
                    zonaHoraria = ZoneId.of(zonaStr);
                } catch (RuntimeException e) {
                    respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Frecuencia o zona horaria inválida\"}");
                    return;
                }
            }

            Tarea tarea;
            if ("FECHA".equals(tipo)) {
                String fechaStr = body.get("fechaLimite");
                Instant fecha;
                try { fecha = Instant.parse(fechaStr); }
                catch (RuntimeException invalid) {
                    respond(ex,400,"application/json","{}");
                    return;
                }
                tarea = new TareaConFechaLimite(titulo, descripcion == null ? "" : descripcion, prio, fecha);
            } else {
                tarea = new TareaSimple(titulo, descripcion == null ? "" : descripcion, prio);
            }
            tarea.setInicioProgramado(inicioProgramado);
            tarea.setFinProgramado(finProgramado);

            if (subtareasStr != null && !subtareasStr.isBlank()) {
                for (String sub : subtareasStr.split("\\|")) {
                    if (!sub.trim().isEmpty()) tarea.agregarSubtarea(new Subtarea(sub.trim()));
                }
            }

            List<Integer> ocurrencias = frecuencia == null
                ? List.of(gestor.crearTarea(tarea, nombre, compartirCon))
                : gestor.crearSerieRecurrente(tarea, nombre, compartirCon, frecuencia, zonaHoraria, 12);
            int newId = ocurrencias.isEmpty() ? -1 : ocurrencias.get(0);
            if (newId > 0) {
                actividad.record(ex,newId,nombre,"Tarea creada");
                respond(ex, 200, "application/json", "{\"ok\":true,\"id\":" + newId +
                    ",\"ocurrencias\":" + ocurrencias.size() + "}");
            } else {
                respond(ex, 500, "application/json", "{\"ok\":false,\"mensaje\":\"Error al guardar en base de datos\"}");
            }
            return;
        }

        // POST /api/tareas/{id}/compartir
        Matcher mShare = Pattern.compile("/api/tareas/(\\d+)/compartir").matcher(path);
        if ("POST".equals(method) && mShare.matches()) {
            int id = Integer.parseInt(mShare.group(1));
            var body = readFields(ex);
            String nombre = body.get("usuario");
            String compCon = body.get("compartirCon");

            if (nombre != null && compCon != null && !compCon.isBlank()) {
                String target = compCon.trim();
                if (nombre.equalsIgnoreCase(target)) {
                    respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"No puedes compartir una tarea contigo mismo\"}");
                    return;
                }
                Usuario targetUser = gestor.getUsuario(target);
                if (targetUser == null) {
                    respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"El usuario '" + esc(target) + "' no existe. Debe registrarse primero.\"}");
                    return;
                }
                boolean ok = gestor.compartirTarea(id, nombre, target);
                if (ok) {
                    respond(ex, 200, "application/json", "{\"ok\":true}");
                    return;
                } else {
                    respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Error al compartir la tarea\"}");
                    return;
                }
            }
            respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Datos incompletos\"}");
            return;
        }

        // PUT /api/tareas/{id}/fecha
        Matcher mFecha = Pattern.compile("/api/tareas/(\\d+)/fecha").matcher(path);
        if ("PUT".equals(method) && mFecha.matches()) {
            int id = Integer.parseInt(mFecha.group(1));
            var body = readFields(ex);
            String nombre = body.get("usuario");
            String fechaStr = body.get("fechaLimite");
            try {
                if (nombre == null || fechaStr == null) throw new IllegalArgumentException("Datos incompletos");
                Instant fecha = Instant.parse(fechaStr);
                boolean ok = gestor.actualizarFechaLimite(id, nombre, fecha);
                respond(ex, ok ? 200 : 403, "application/json", ok
                    ? "{\"ok\":true}"
                    : "{\"ok\":false,\"mensaje\":\"No puedes cambiar la fecha de esta tarea\"}");
            } catch (Exception e) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Fecha límite inválida\"}");
            }
            return;
        }

        Matcher mPlanificacion = Pattern.compile("/api/tareas/(\\d+)/planificacion").matcher(path);
        if ("PUT".equals(method) && mPlanificacion.matches()) {
            int id = Integer.parseInt(mPlanificacion.group(1));
            var body = readFields(ex);
            String nombre = body.get("usuario");
            try {
                Instant inicio = parseOptionalInstant(body.get("inicioProgramado"));
                Instant fin = parseOptionalInstant(body.get("finProgramado"));
                validatePlanificacion(inicio, fin);
                boolean ok = nombre != null && gestor.actualizarPlanificacion(id, nombre, inicio, fin);
                respond(ex, ok ? 200 : 403, "application/json", ok
                    ? "{\"ok\":true}"
                    : "{\"ok\":false,\"mensaje\":\"No puedes cambiar la planificación de esta tarea\"}");
            } catch (RuntimeException e) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"El inicio y el fin del bloque deben ser válidos y el fin posterior al inicio\"}");
            }
            return;
        }

        // PUT /api/tareas/{id}/estado
        Matcher mPut = Pattern.compile("/api/tareas/(\\d+)/estado").matcher(path);
        if ("PUT".equals(method) && mPut.matches()) {
            int    id     = Integer.parseInt(mPut.group(1));
            var body = readFields(ex);
            String nombre = body.get("usuario");
            String estStr = body.get("estado");

            try {
                Estado nuevoEst = Estado.fromString(estStr);
                boolean ok = gestor.actualizarEstado(id, nombre, nuevoEst);
                int ocurrenciasCreadas = ok && nuevoEst == Estado.COMPLETADA
                    ? gestor.asegurarOcurrenciasFuturas(id, nombre, 12)
                    : 0;
                if (ok) {
                    respond(ex, 200, "application/json",
                        "{\"ok\":true,\"ocurrenciasCreadas\":" + ocurrenciasCreadas + "}");
                } else {
                    respond(ex, 404, "application/json", "{\"ok\":false}");
                }
            } catch (Exception ignored) {
                respond(ex, 400, "application/json", "{\"ok\":false}");
            }
            return;
        }

        // PUT /api/tareas/{id}/subtarea
        Matcher mSub = Pattern.compile("/api/tareas/(\\d+)/subtarea").matcher(path);
        if ("PUT".equals(method) && mSub.matches()) {
            int    id     = Integer.parseInt(mSub.group(1));
            var body = readFields(ex);
            String nombre = body.get("usuario");
            String compStr = body.get("completada");
            String subIdStr = body.get("subtareaId");

            try {
                if (nombre == null || subIdStr == null || compStr == null
                        || !("true".equalsIgnoreCase(compStr) || "false".equalsIgnoreCase(compStr))) {
                    respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Datos incompletos\"}");
                } else {
                    int subtareaId = Integer.parseInt(subIdStr);
                    boolean completada = Boolean.parseBoolean(compStr);
                    if (!gestor.actualizarSubtarea(id, nombre, subtareaId, completada)) {
                        respond(ex, 404, "application/json", "{\"ok\":false,\"mensaje\":\"No se encontró la subtarea\"}");
                        return;
                    }

                    Tarea t = gestor.buscarTarea(id, nombre);
                    int ocurrenciasCreadas = 0;
                    String nuevoEstado = t != null ? t.getEstado().name() : "PENDIENTE";

                    if (t != null) {
                        boolean allComplete = t.getSubtareas().stream().allMatch(Subtarea::isCompletada);
                        if (allComplete && t.getEstado() != Estado.COMPLETADA) {
                            gestor.actualizarEstado(id, nombre, Estado.COMPLETADA);
                            ocurrenciasCreadas = gestor.asegurarOcurrenciasFuturas(id, nombre, 12);
                            nuevoEstado = Estado.COMPLETADA.name();
                        } else if (!allComplete && t.getEstado() == Estado.COMPLETADA) {
                            gestor.actualizarEstado(id, nombre, Estado.EN_PROGRESO);
                            nuevoEstado = Estado.EN_PROGRESO.name();
                        }
                    }

                    respond(ex, 200, "application/json",
                        "{\"ok\":true,\"nuevoEstado\":\"" + nuevoEstado + "\"" +
                        ",\"ocurrenciasCreadas\":" + ocurrenciasCreadas + "}");
                }
            } catch (Exception e) {
                respond(ex, 500, "application/json", "{\"ok\":false}");
            }
            return;
        }

        // PUT /api/tareas/{id}/repeticion/detener
        Matcher mStopRecurrence = Pattern.compile("/api/tareas/(\\d+)/repeticion/detener").matcher(path);
        if ("PUT".equals(method) && mStopRecurrence.matches()) {
            int id = Integer.parseInt(mStopRecurrence.group(1));
            String nombre = readFields(ex).get("usuario");
            boolean ok = nombre != null && gestor.detenerSerieRecurrente(id, nombre);
            respond(ex, ok ? 200 : 403, "application/json", ok
                ? "{\"ok\":true}"
                : "{\"ok\":false,\"mensaje\":\"No se pudo detener esta repetición\"}");
            return;
        }

        // PUT /api/tareas/{id}
        Matcher mUpdate = Pattern.compile("/api/tareas/(\\d+)").matcher(path);
        if ("PUT".equals(method) && mUpdate.matches()) {
            int id = Integer.parseInt(mUpdate.group(1));
            var body = readFields(ex);
            String nombre = body.get("usuario");
            String tipo = body.get("tipo");
            String titulo = body.get("titulo");
            String descripcion = body.get("descripcion");
            String prioridadStr = body.get("prioridad");
            String fechaStr = body.get("fechaLimite");
            String subtareasStr = body.get("subtareas");
            String inicioProgramadoStr = body.get("inicioProgramado");
            String finProgramadoStr = body.get("finProgramado");

            if (nombre == null || titulo == null || titulo.isBlank()
                    || prioridadStr == null || !("SIMPLE".equals(tipo) || "FECHA".equals(tipo))) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Datos inválidos\"}");
                return;
            }

            try {
                Prioridad prioridad = Prioridad.valueOf(prioridadStr.toUpperCase(Locale.ROOT));
                Instant fecha = null;
                if ("FECHA".equals(tipo)) {
                    if (fechaStr == null) throw new IllegalArgumentException("Falta la fecha límite");
                    fecha = Instant.parse(fechaStr);
                }
                Instant inicioProgramado = parseOptionalInstant(inicioProgramadoStr);
                Instant finProgramado = parseOptionalInstant(finProgramadoStr);
                validatePlanificacion(inicioProgramado, finProgramado);

                Tarea cambios = "FECHA".equals(tipo)
                    ? new TareaConFechaLimite(titulo, descripcion == null ? "" : descripcion, prioridad, fecha)
                    : new TareaSimple(titulo, descripcion == null ? "" : descripcion, prioridad);
                cambios.setInicioProgramado(inicioProgramado);
                cambios.setFinProgramado(finProgramado);
                if (subtareasStr != null && !subtareasStr.isBlank()) {
                    for (String subtarea : subtareasStr.split("\\|")) {
                        if (!subtarea.trim().isEmpty()) cambios.agregarSubtarea(new Subtarea(subtarea.trim()));
                    }
                }

                boolean ok = gestor.actualizarTarea(id, nombre, cambios);
                respond(ex, ok ? 200 : 403, "application/json", ok
                    ? "{\"ok\":true}"
                    : "{\"ok\":false,\"mensaje\":\"No puedes editar esta tarea\"}");
            } catch (RuntimeException e) {
                respond(ex, 400, "application/json", "{\"ok\":false,\"mensaje\":\"Datos inválidos\"}");
            }
            return;
        }

        // DELETE /api/tareas/{id}?usuario=X
        Matcher mDel = Pattern.compile("/api/tareas/(\\d+)").matcher(path);
        if ("DELETE".equals(method) && mDel.matches()) {
            int    id     = Integer.parseInt(mDel.group(1));
            String nombre = queryParam(query, "usuario");
            if (nombre!=null && gestor.eliminarTarea(id, nombre)) {
                actividad.record(ex,id,nombre,"Tarea retirada de la lista");
                respond(ex, 200, "application/json", "{\"ok\":true}");
            } else {
                respond(ex, 404, "application/json", "{\"ok\":false}");
            }
            return;
        }

        respond(ex, 404, "application/json", "{\"error\":\"ruta desconocida\"}");
    }
}
