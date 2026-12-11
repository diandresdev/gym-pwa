<?php
require_once __DIR__ . '/config/auth_guard.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responderJSON(["error" => "Método no permitido"], 405);
    exit;
}

$usuario = exigirUsuario($pdo);
$usuario_id = $usuario['id'];
$input = leerBodyJSON();

/** Convierte cualquier valor a string limpio (evita errores si llega un array/objeto). */
function textoSeguro($valor): string {
    return is_scalar($valor) ? trim((string)$valor) : '';
}

/* ---------- LIMPIAR TODO ---------- */
if (is_array($input) && ($input['accion'] ?? '') === 'limpiar_todo') {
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
        error_log("Error al limpiar datos en importar.php: " . $e->getMessage());
        responderJSON(["error" => "Error interno al limpiar los datos."], 500);
    }
    exit;
}

/* ---------- IMPORTAR ---------- */
if (!is_array($input) || empty($input)) {
    responderJSON(["error" => "El archivo JSON está vacío o no es válido"], 400);
    exit;
}

// Si el JSON es un arreglo directo [...], detectar si son ejercicios o rutinas
$listaEjercicios = $input['ejercicios'] ?? $input['exercises'] ?? [];
$listaRutinas = $input['rutinas'] ?? $input['entrenamientos'] ?? $input['dias'] ?? $input['workouts'] ?? [];

if (empty($listaEjercicios) && empty($listaRutinas) && isset($input[0]) && is_array($input[0])) {
    if (isset($input[0]['ejercicios']) || isset($input[0]['exercises']) || isset($input[0]['dia']) || isset($input[0]['dia_semana'])) {
        $listaRutinas = $input;
    } elseif (isset($input[0]['nombre']) || isset($input[0]['name'])) {
        $listaEjercicios = $input;
    }
}

if (!is_array($listaEjercicios)) $listaEjercicios = [];
if (!is_array($listaRutinas)) $listaRutinas = [];

if (empty($listaEjercicios) && empty($listaRutinas)) {
    responderJSON(["error" => "Estructura no reconocida. Incluye 'ejercicios' o 'rutinas' en tu JSON."], 400);
    exit;
}

$mapaDias = [
    'lunes' => 1, 'martes' => 2, 'miercoles' => 3, 'miércoles' => 3,
    'jueves' => 4, 'viernes' => 5, 'sabado' => 6, 'sábado' => 6, 'domingo' => 7
];

try {
    $pdo->beginTransaction();

    $nuevosEjercicios = 0;
    $nuevasRutinas = 0;

    $stmtBuscarEj = $pdo->prepare("SELECT id FROM ejercicios WHERE LOWER(nombre) = LOWER(?) AND usuario_id = ? LIMIT 1");
    $stmtCrearEj = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?) RETURNING id");

    // Obtiene el ejercicio si ya existe o lo crea al instante
    $obtenerOCrearEjercicio = function ($nombre, $grupo) use ($stmtBuscarEj, $stmtCrearEj, $usuario_id, &$nuevosEjercicios) {
        $stmtBuscarEj->execute([$nombre, $usuario_id]);
        $id = $stmtBuscarEj->fetchColumn();
        if (!$id) {
            $stmtCrearEj->execute([$nombre, $grupo !== '' ? $grupo : 'General', $usuario_id]);
            $id = $stmtCrearEj->fetchColumn();
            $nuevosEjercicios++;
        }
        return $id;
    };

    // 1. Importar ejercicios sueltos
    foreach ($listaEjercicios as $ej) {
        if (!is_array($ej)) continue;
        $nombre = textoSeguro($ej['nombre'] ?? $ej['name'] ?? '');
        $grupo = textoSeguro($ej['grupo_muscular'] ?? $ej['grupo'] ?? $ej['musculo'] ?? '');
        if ($nombre !== '') {
            $obtenerOCrearEjercicio($nombre, $grupo);
        }
    }

    // 2. Importar rutinas (y auto-crear sus ejercicios si no existen)
    if (!empty($listaRutinas)) {
        // Solo 2 valores posibles (lista blanca), por eso es seguro interpolarlo en el SQL
        $colDia = 'dia_semana';
        $checkCol = $pdo->query("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rutinas' AND column_name = 'dia'");
        if ($checkCol && $checkCol->fetchColumn()) {
            $colDia = 'dia';
        }

        $stmtBuscarRut = $pdo->prepare("SELECT id FROM rutinas WHERE usuario_id = ? AND {$colDia} = ? AND LOWER(nombre) = LOWER(?) LIMIT 1");
        $stmtRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, {$colDia}, nombre) VALUES (?, ?, ?) RETURNING id");
        $stmtBuscarAsig = $pdo->prepare("SELECT 1 FROM rutina_ejercicios WHERE rutina_id = ? AND ejercicio_id = ? LIMIT 1");
        $stmtActAsig = $pdo->prepare("UPDATE rutina_ejercicios SET series_objetivo = ? WHERE rutina_id = ? AND ejercicio_id = ?");
        $stmtAsig = $pdo->prepare("INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo) VALUES (?, ?, ?)");

        foreach ($listaRutinas as $rutina) {
            if (!is_array($rutina)) continue;

            // mb_strtolower para que "MIÉRCOLES" / "SÁBADO" también funcionen
            $diaRaw = mb_strtolower(textoSeguro($rutina['dia'] ?? $rutina['dia_semana'] ?? '1'), 'UTF-8');
            $diaNum = is_numeric($diaRaw) ? intval($diaRaw) : ($mapaDias[$diaRaw] ?? 1);
            if ($diaNum < 1 || $diaNum > 7) $diaNum = 1;

            $nombreRutina = textoSeguro($rutina['nombre_rutina'] ?? $rutina['nombre'] ?? $rutina['rutina'] ?? '');
            if ($nombreRutina === '') continue;

            // Reutilizar la rutina si ya existe (evita duplicados al cargar el Pack Base dos veces)
            $stmtBuscarRut->execute([$usuario_id, $diaNum, $nombreRutina]);
            $rutinaId = $stmtBuscarRut->fetchColumn();
            if (!$rutinaId) {
                $stmtRut->execute([$usuario_id, $diaNum, $nombreRutina]);
                $rutinaId = $stmtRut->fetchColumn();
                $nuevasRutinas++;
            }

            $ejerciciosRutina = $rutina['ejercicios'] ?? $rutina['exercises'] ?? [];
            if ($rutinaId && is_array($ejerciciosRutina)) {
                foreach ($ejerciciosRutina as $item) {
                    if (!is_array($item)) continue;
                    $nombreEj = textoSeguro($item['nombre'] ?? $item['ejercicio'] ?? '');
                    $grupoEj = textoSeguro($item['grupo_muscular'] ?? $item['grupo'] ?? '');
                    $series = intval($item['series_objetivo'] ?? $item['series'] ?? 3);
                    if ($series < 1) $series = 3;
                    if ($series > 10) $series = 10;

                    if ($nombreEj === '') continue;

                    $ejercicioId = $obtenerOCrearEjercicio($nombreEj, $grupoEj);

                    $stmtBuscarAsig->execute([$rutinaId, $ejercicioId]);
                    if ($stmtBuscarAsig->fetchColumn()) {
                        $stmtActAsig->execute([$series, $rutinaId, $ejercicioId]);
                    } else {
                        $stmtAsig->execute([$rutinaId, $ejercicioId, $series]);
                    }
                }
            }
        }
    }

    $pdo->commit();
    responderJSON([
        "exito" => true,
        "mensaje" => "¡Importación lista! Ejercicios nuevos: {$nuevosEjercicios}, rutinas nuevas: {$nuevasRutinas}."
    ]);

} catch (Exception $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Error en importar.php: " . $e->getMessage());
    responderJSON(["error" => "Error interno al procesar la importación."], 500);
}