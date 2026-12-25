package com.taskdle.api;

import java.util.Map;
import org.junit.jupiter.api.Test;
import com.google.gson.JsonParser;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.sun.net.httpserver.*;
import com.taskdle.service.GestorUsuarios;

class TaskDeltaTest {
    @Test void cursorAndRemoval() {
        var delta=new TaskDelta();
        var rows=Map.of(12,"{\"id\":12}");
        var first=JsonParser.parseString(delta.diff("Ana","initial",rows)).getAsJsonObject();
        String cursor=first.get("cursor").getAsString();
        assertTrue(first.get("reset").getAsBoolean());
        assertTrue(delta.diff("Ana",cursor,rows).contains("\"changed\":[]"));
        assertTrue(delta.diff("Ana",cursor,Map.of()).contains("\"removed\":[12]"));
        assertTrue(delta.diff("Mario",cursor,rows).contains("\"reset\":true"));
    }

    @Test void activityRequiresSession() throws Exception {
        GestorUsuarios users=mock(GestorUsuarios.class);
        HttpExchange request=mock(HttpExchange.class);
        when(request.getRequestHeaders()).thenReturn(new Headers());
        when(request.getResponseHeaders()).thenReturn(new Headers());
        when(request.getResponseBody()).thenReturn(java.io.OutputStream.nullOutputStream());
        new ActividadController(users).handle(request);
        verify(request).sendResponseHeaders(eq(401),anyLong());
        verifyNoInteractions(users);
    }
}
