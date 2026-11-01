<?php
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/config/auth_guard.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responderJSON(["error" => "Método no permitido"], 405);
}

$input = leerBodyJSON();
$usuario_id = $usuarioActual['id'];

if (!isset($input['ejercicios']) && !isset($input['rutinas'])) {
    responderJSON(["error" => "El JSON debe contener 'ejercicios' o 'rutinas'"], 400);
}

$mapaDias = [
    'lunes' => 1, 'martes' => 2, 'miercoles' => 3, 'miércoles' => 3,
    'jueves' => 4, 'viernes' => 5, 'sabado' => 6, 'sábado' => 6, 'domingo' => 7
];

try {
    $pdo->beginTransaction();

    // 1. Importar ejercicios evitando duplicados del mismo usuario
    if (isset($input['ejercicios']) && is_array($input['ejercicios'])) {
        $stmtCheck = $pdo->prepare("SELECT id FROM ejercicios WHERE LOWER(nombre) = LOWER(?) AND usuario_id = ?");
        $stmtInsert = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?)");

        foreach ($input['ejercicios'] as $ej) {
            $nombre = trim($ej['nombre'] ?? '');
            $grupo = trim($ej['grupo_muscular'] ?? 'Pecho');
            if ($nombre !== '') {
                $stmtCheck->execute([$nombre, $usuario_id]);
                if (!$stmtCheck->fetchColumn()) {
                    $stmtInsert->execute([$nombre, $grupo, $usuario_id]);
                }
            }
        }
    }

    // 2. Importar rutinas y asignar sus ejercicios
    if (isset($input['rutinas']) && is_array($input['rutinas'])) {
        // Detectar si la columna en la tabla rutinas se llama dia_semana o dia
        $colDia = 'dia_semana';
        $checkCol = $pdo->query("SELECT column_name FROM information_schema.columns WHERE table_name = 'rutinas' AND column_name = 'dia'");
        if ($checkCol && $checkCol->fetchColumn()) {
            $colDia = 'dia';
        }

        foreach ($input['rutinas'] as $rutina) {
            $diaRaw = strtolower(trim((string)($rutina['dia'] ?? '')));
            $diaNum = is_numeric($diaRaw) ? intval($diaRaw) : ($mapaDias[$diaRaw] ?? 1);
            $nombreRutina = trim($rutina['nombre_rutina'] ?? '');

            if ($nombreRutina !== '') {
                $stmtRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, {$colDia}, nombre) VALUES (?, ?, ?) RETURNING id");
                $stmtRut->execute([$usuario_id, $diaNum, $nombreRutina]);
                $rutinaId = $stmtRut->fetchColumn();

                if ($rutinaId && isset($rutina['ejercicios']) && is_array($rutina['ejercicios'])) {
                    $stmtAsig = $pdo->prepare("
                        INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo)
                        SELECT ?, id, ? FROM ejercicios WHERE LOWER(nombre) = LOWER(?) AND usuario_id = ?
                        LIMIT 1
                    ");
                    foreach ($rutina['ejercicios'] as $item) {
                        $nombreEj = trim($item['nombre'] ?? '');
                        $series = intval($item['series_objetivo'] ?? 3);
                        if ($nombreEj !== '') {
                            $stmtAsig->execute([$rutinaId, $series, $nombreEj, $usuario_id]);
                        }
                    }
                }
            }
        }
    }

    $pdo->commit();
    responderJSON(["exito" => true, "mensaje" => "¡Ejercicios y rutinas importados correctamente!"]);

} catch (Exception $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    responderJSON(["error" => "Error al procesar el JSON: " . $e->getMessage()], 500);
}
?>