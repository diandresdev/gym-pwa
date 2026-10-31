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

    // Obtiene el peso máximo levantado por cada mes en PostgreSQL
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