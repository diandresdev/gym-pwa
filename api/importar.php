<?php
require_once __DIR__ . '/config/auth_guard.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responderJSON(["error" => "Método no permitido"], 405);
}

$usuario = exigirUsuario($pdo);
$usuario_id = $usuario['id'];
$input = leerBodyJSON();

if (isset($input['accion']) && $input['accion'] === 'limpiar_todo') {
    try {
        $pdo->beginTransaction();
        // Borrar en orden por las llaves foráneas
        $stmt1 = $pdo->prepare("DELETE FROM rutina_ejercicios WHERE rutina_id IN (SELECT id FROM rutinas WHERE usuario_id = ?)");
        $stmt1->execute([$usuario_id]);

        $stmt2 = $pdo->prepare("DELETE FROM rutinas WHERE usuario_id = ?");
        $stmt2->execute([$usuario_id]);

        $stmt3 = $pdo->prepare("DELETE FROM ejercicios WHERE usuario_id = ?");
        $stmt3->execute([$usuario_id]);

        $pdo->commit();
        responderJSON(["exito" => true, "mensaje" => "Se han borrado todos los ejercicios y rutinas correctamente."]);
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        responderJSON(["error" => "Error al limpiar datos: " . $e->getMessage()], 500);
    }
}

if (!is_array($input) || empty($input)) {
    responderJSON(["error" => "El archivo JSON está vacío o no es válido"], 400);
}

// Si el JSON es un arreglo directo [...], detectar si son ejercicios o rutinas
$listaEjercicios = $input['ejercicios'] ?? $input['exercises'] ?? [];
$listaRutinas = $input['rutinas'] ?? $input['entrenamientos'] ?? $input['dias'] ?? $input['workouts'] ?? [];

if (empty($listaEjercicios) && empty($listaRutinas) && isset($input[0]) && is_array($input[0])) {
    if (isset($input[0]['ejercicios']) || isset($input[0]['dia']) || isset($input[0]['dia_semana'])) {
        $listaRutinas = $input;
    } elseif (isset($input[0]['nombre'])) {
        $listaEjercicios = $input;
    }
}

if (empty($listaEjercicios) && empty($listaRutinas)) {
    responderJSON(["error" => "Estructura no reconocida. Incluye 'ejercicios' o 'rutinas' en tu JSON."], 400);
}

$mapaDias = [
    'lunes' => 1, 'martes' => 2, 'miercoles' => 3, 'miércoles' => 3,
    'jueves' => 4, 'viernes' => 5, 'sabado' => 6, 'sábado' => 6, 'domingo' => 7
];

try {
    $pdo->beginTransaction();

    $stmtBuscarEj = $pdo->prepare("SELECT id FROM ejercicios WHERE LOWER(nombre) = LOWER(?) AND usuario_id = ? LIMIT 1");
    $stmtCrearEj = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?) RETURNING id");

    // Función interna para obtener o crear un ejercicio al instante
    $obtenerOCrearEjercicio = function($nombre, $grupo) use ($stmtBuscarEj, $stmtCrearEj, $usuario_id) {
        $stmtBuscarEj->execute([$nombre, $usuario_id]);
        $id = $stmtBuscarEj->fetchColumn();
        if (!$id) {
            $stmtCrearEj->execute([$nombre, $grupo ?: 'General', $usuario_id]);
            $id = $stmtCrearEj->fetchColumn();
        }
        return $id;
    };

    // 1. Importar ejercicios sueltos
    foreach ($listaEjercicios as $ej) {
        $nombre = trim($ej['nombre'] ?? $ej['name'] ?? '');
        $grupo = trim($ej['grupo_muscular'] ?? $ej['grupo'] ?? $ej['musculo'] ?? 'Pecho');
        if ($nombre !== '') {
            $obtenerOCrearEjercicio($nombre, $grupo);
        }
    }

    // 2. Importar rutinas (y auto-crear sus ejercicios si no existen)
    if (!empty($listaRutinas)) {
        $colDia = 'dia_semana';
        $checkCol = $pdo->query("SELECT column_name FROM information_schema.columns WHERE table_name = 'rutinas' AND column_name = 'dia'");
        if ($checkCol && $checkCol->fetchColumn()) {
            $colDia = 'dia';
        }

        $stmtRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, {$colDia}, nombre) VALUES (?, ?, ?) RETURNING id");
        $stmtAsig = $pdo->prepare("INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo) VALUES (?, ?, ?)");

        foreach ($listaRutinas as $rutina) {
            $diaRaw = strtolower(trim((string)($rutina['dia'] ?? $rutina['dia_semana'] ?? '1')));
            $diaNum = is_numeric($diaRaw) ? intval($diaRaw) : ($mapaDias[$diaRaw] ?? 1);
            $nombreRutina = trim($rutina['nombre_rutina'] ?? $rutina['nombre'] ?? $rutina['rutina'] ?? '');

            if ($nombreRutina !== '') {
                $stmtRut->execute([$usuario_id, $diaNum, $nombreRutina]);
                $rutinaId = $stmtRut->fetchColumn();

                $ejerciciosRutina = $rutina['ejercicios'] ?? $rutina['exercises'] ?? [];
                if ($rutinaId && is_array($ejerciciosRutina)) {
                    foreach ($ejerciciosRutina as $item) {
                        $nombreEj = trim($item['nombre'] ?? $item['ejercicio'] ?? '');
                        $grupoEj = trim($item['grupo_muscular'] ?? $item['grupo'] ?? 'General');
                        $series = intval($item['series_objetivo'] ?? $item['series'] ?? 3);

                        if ($nombreEj !== '') {
                            $ejercicioId = $obtenerOCrearEjercicio($nombreEj, $grupoEj);
                            $stmtAsig->execute([$rutinaId, $ejercicioId, $series]);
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
    responderJSON(["error" => "Error en base de datos: " . $e->getMessage()], 500);
}
?>