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
        SELECT TO_CHAR(fecha, 'YYYY-MM') AS mes, 
               MAX(peso) AS peso_maximo
        FROM historial_series
        WHERE usuario_id = ? AND ejercicio_id = ?
        GROUP BY TO_CHAR(fecha, 'YYYY-MM')
        ORDER BY mes ASC
    ");
    $stmt->execute([$targetId, $ejercicioId]);
    responderJSON($stmt->fetchAll());
}

if ($accion === 'historial') {
    $rango = ($_GET['rango'] ?? 'semana') === 'mes' ? '30 days' : '7 days';

    // Comparar contra la fecha actual de Perú (UTC-5) para coincidir con entreno.php
    $stmt = $pdo->prepare("
        SELECT TO_CHAR(h.fecha, 'YYYY-MM-DD') AS fecha_dia,
               e.nombre AS ejercicio,
               e.grupo_muscular,
               COUNT(*) AS total_series,
               MAX(h.peso) AS peso_max,
               SUM(h.peso * h.repeticiones) AS volumen_total
        FROM historial_series h
        INNER JOIN ejercicios e ON e.id = h.ejercicio_id
        WHERE h.usuario_id = ? 
          AND h.fecha >= ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date - INTERVAL '$rango')::date
        GROUP BY TO_CHAR(h.fecha, 'YYYY-MM-DD'), e.nombre, e.grupo_muscular
        ORDER BY fecha_dia DESC, e.nombre ASC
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