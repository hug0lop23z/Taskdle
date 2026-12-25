package com.taskdle.api;

import java.util.*;

/** Última instantánea por usuario. Un cursor caducado devuelve la lista completa. */
final class TaskDelta {
    private record Snapshot(String cursor, Map<Integer,String> rows) {}
    private final Map<String,Snapshot> cache = new LinkedHashMap<>() {
        protected boolean removeEldestEntry(Map.Entry<String,Snapshot> e) { return size()>128; }
    };

    synchronized String diff(String user,String cursor,Map<Integer,String> rows) {
        Snapshot old = cache.get(user);
        boolean reset = old==null || !old.cursor().equals(cursor);
        Map<Integer,String> previous = reset ? Map.of() : old.rows();
        List<String> changed = new ArrayList<>();
        rows.forEach((id,json) -> { if (!json.equals(previous.get(id))) changed.add(json); });
        Set<Integer> removed = new HashSet<>(previous.keySet());
        removed.removeAll(rows.keySet());
        String next = reset || !changed.isEmpty() || !removed.isEmpty() ? UUID.randomUUID().toString() : cursor;
        cache.put(user,new Snapshot(next,rows));
        return "{\"reset\":"+reset+",\"cursor\":\""+next+"\",\"removed\":"+removed+
            ",\"changed\":["+String.join(",",changed)+"]}";
    }
}
