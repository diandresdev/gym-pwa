<?php
require_once __DIR__ . '/config/auth_guard.php';

$usuario = exigirUsuario($pdo);
$targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);
$accion = $_GET['accion'] ?? 'grafico';

if ($accion === 'grafico') {
    $ejercicioId = (int)($_GET['ejercicio_id'] ?? 0);

    if (!$ejercicioId) {
        responderJSON([]);
    }

    $stmt = $pdo->prepare("
        SELECT COALESCE(NULLIF(h.sesion_id, ''), TO_CHAR(h.fecha, 'YYYY-MM-DD')) AS sesion_key,
               TO_CHAR(h.fecha, 'YYYY-MM-DD') AS fecha,
               TO_CHAR(h.fecha, 'YYYY-MM') AS mes,
               COALESCE(NULLIF(MAX(h.rutina_nombre), ''), 'Entrenamiento') AS rutina_nombre,
               MAX(h.peso) AS peso_maximo,
               ROUND(COALESCE(SUM(h.peso * h.repeticiones), 0)::numeric, 2) AS volumen,
               ROUND(COALESCE(MAX(h.peso * (1 + h.repeticiones / 30.0)), 0)::numeric, 1) AS e1rm,
               MIN(h.id) AS primer_id
        FROM historial_series h
        WHERE h.usuario_id = ? AND h.ejercicio_id = ?
        GROUP BY COALESCE(NULLIF(h.sesion_id, ''), TO_CHAR(h.fecha, 'YYYY-MM-DD')),
                 TO_CHAR(h.fecha, 'YYYY-MM-DD'),
                 TO_CHAR(h.fecha, 'YYYY-MM')
        ORDER BY fecha ASC, primer_id ASC
    ");
    $stmt->execute([$targetId, $ejercicioId]);
    responderJSON($stmt->fetchAll());
}

if ($accion === 'historial') {
    $rango = ($_GET['rango'] ?? 'semana') === 'mes' ? '30 days' : '7 days';

    // Comparar contra la fecha actual de Perú (UTC-5) para coincidir con entreno.php
    $stmt = $pdo->prepare("
        SELECT COALESCE(NULLIF(h.sesion_id, ''), TO_CHAR(h.fecha, 'YYYY-MM-DD')) AS sesion_key,
               TO_CHAR(h.fecha, 'YYYY-MM-DD') AS fecha_dia,
               COALESCE(NULLIF(MAX(h.rutina_nombre), ''), 'Entrenamiento') AS rutina_nombre,
               MAX(h.duracion_sec) AS duracion_sec,
               e.id AS ejercicio_id,
               e.nombre AS ejercicio,
               e.grupo_muscular,
               COUNT(*) AS total_series,
               MAX(h.peso) AS peso_max,
               SUM(h.peso * h.repeticiones) AS volumen_total,
               (ARRAY_AGG(h.peso ORDER BY (h.peso * h.repeticiones) DESC, h.peso DESC, h.id ASC))[1] AS mejor_peso,
               (ARRAY_AGG(h.repeticiones ORDER BY (h.peso * h.repeticiones) DESC, h.peso DESC, h.id ASC))[1] AS mejor_reps,
               MAX(h.id) AS ultimo_id
        FROM historial_series h
        INNER JOIN ejercicios e ON e.id = h.ejercicio_id
        WHERE h.usuario_id = ? 
          AND h.fecha >= ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date - INTERVAL '$rango')::date
        GROUP BY COALESCE(NULLIF(h.sesion_id, ''), TO_CHAR(h.fecha, 'YYYY-MM-DD')),
                 TO_CHAR(h.fecha, 'YYYY-MM-DD'),
                 e.id,
                 e.nombre,
                 e.grupo_muscular
        ORDER BY fecha_dia DESC, ultimo_id DESC, e.nombre ASC
    ");
    $stmt->execute([$targetId]);
    responderJSON($stmt->fetchAll());
}

if ($accion === 'csv') {
    $stmt = $pdo->prepare("
        SELECT h.fecha, e.nombre AS ejercicio, e.grupo_muscular, 
               h.numero_serie, h.peso, h.repeticiones, h.rir
        FROM historial_series h
        INNER JOIN ejercicios e ON e.id = h.ejercicio_id
        WHERE h.usuario_id = ?
        ORDER BY h.fecha DESC, e.nombre ASC, h.numero_serie ASC
    ");
    $stmt->execute([$targetId]);
    responderJSON($stmt->fetchAll());
}

responderJSON(["error" => "Acción de progreso no válida"], 400);
?>