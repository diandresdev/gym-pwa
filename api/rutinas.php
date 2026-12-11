<?php
require_once __DIR__ . '/config/auth_guard.php';

function verificarEjerciciosPropios($pdo, $usuarioId, array $ejercicioIds) {
    $unicos = array_values(array_unique(array_map('intval', $ejercicioIds)));
    if (empty($unicos)) {
        return true;
    }
    foreach ($unicos as $eid) {
        if ($eid <= 0) return false;
    }
    $placeholders = implode(',', array_fill(0, count($unicos), '?'));
    $stmt = $pdo->prepare("SELECT id FROM ejercicios WHERE usuario_id = ? AND id IN ($placeholders)");
    $stmt->execute(array_merge([(int)$usuarioId], $unicos));
    return count($stmt->fetchAll(PDO::FETCH_COLUMN)) === count($unicos);
}

function tieneColumnaRepeticionesObjetivo($pdo) {
    static $existe = null;
    if ($existe !== null) {
        return $existe;
    }
    $stmt = $pdo->prepare("
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'rutina_ejercicios'
          AND column_name = 'repeticiones_objetivo'
        LIMIT 1
    ");
    $stmt->execute();
    $existe = (bool)$stmt->fetchColumn();
    return $existe;
}

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);

    $stmt = $pdo->prepare("
        SELECT id, nombre, dia_semana 
        FROM rutinas 
        WHERE usuario_id = ? 
        ORDER BY dia_semana ASC, id ASC
    ");
    $stmt->execute([$targetId]);
    $rutinas = $stmt->fetchAll();

    $stmtDetalle = $pdo->prepare("
        SELECT re.id AS asignacion_id, re.ejercicio_id, e.nombre, e.grupo_muscular, 
               re.series_objetivo, re.descanso_segundos, re.orden
        FROM rutina_ejercicios re
        INNER JOIN ejercicios e ON e.id = re.ejercicio_id
        WHERE re.rutina_id = ?
        ORDER BY re.orden ASC, re.id ASC
    ");

    foreach ($rutinas as &$r) {
        $stmtDetalle->execute([$r['id']]);
        $r['ejercicios'] = $stmtDetalle->fetchAll();
    }

    responderJSON($rutinas);
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = $input['accion'] ?? '';

    if ($accion === 'crear_rutina') {
        $nombre = trim($input['nombre'] ?? '');
        $dia = (int)($input['dia_semana'] ?? 1);

        if (!$nombre || $dia < 1 || $dia > 7) {
            responderJSON(["error" => "Datos de rutina inválidos"], 400);
        }

        $stmt = $pdo->prepare("
            INSERT INTO rutinas (usuario_id, nombre, dia_semana) 
            VALUES (?, ?, ?) 
            RETURNING id, nombre, dia_semana
        ");
        $stmt->execute([$usuario['id'], $nombre, $dia]);
        responderJSON($stmt->fetch(), 201);
    }

    if ($accion === 'asignar_ejercicio') {
        $rutinaId = (int)($input['rutina_id'] ?? 0);
        $ejercicioId = (int)($input['ejercicio_id'] ?? 0);
        $series = (int)($input['series_objetivo'] ?? 3);
        if ($series < 1 || $series > 20) {
            responderJSON(["error" => "Las series objetivo deben estar entre 1 y 20"], 400);
        }

        // Verifica que la rutina y el ejercicio pertenezcan al usuario autenticado
        $check = $pdo->prepare("SELECT id FROM rutinas WHERE id = ? AND usuario_id = ?");
        $check->execute([$rutinaId, $usuario['id']]);
        if (!$check->fetch()) {
            responderJSON(["error" => "Rutina no encontrada o sin permiso"], 403);
        }

        if ($ejercicioId <= 0 || !verificarEjerciciosPropios($pdo, $usuario['id'], [$ejercicioId])) {
            responderJSON(["error" => "Ejercicio no encontrado o sin permiso"], 403);
        }

        $stmtOrden = $pdo->prepare("SELECT COALESCE(MAX(orden), 0) + 1 FROM rutina_ejercicios WHERE rutina_id = ?");
        $stmtOrden->execute([$rutinaId]);
        $siguienteOrden = (int)$stmtOrden->fetchColumn();

        $stmt = $pdo->prepare("
            INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, descanso_segundos, orden)
            VALUES (?, ?, ?, 120, ?)
            RETURNING id
        ");
        $stmt->execute([$rutinaId, $ejercicioId, $series, $siguienteOrden]);
        responderJSON(["mensaje" => "Ejercicio asignado a la rutina"], 201);
    }

    if ($accion === 'actualizar_rutina') {
        $rutinaId = (int)($input['rutina_id'] ?? 0);
        $nombre = trim((string)($input['nombre'] ?? ''));
        $ejerciciosIn = $input['ejercicios'] ?? [];

        if ($rutinaId <= 0 || $nombre === '') {
            responderJSON(["error" => "Datos de rutina inválidos"], 400);
        }
        $nombre = function_exists('mb_substr') ? mb_substr($nombre, 0, 100, 'UTF-8') : substr($nombre, 0, 100);

        if (!is_array($ejerciciosIn)) {
            responderJSON(["error" => "Lista de ejercicios no válida"], 400);
        }

        $checkRut = $pdo->prepare("SELECT id, dia_semana FROM rutinas WHERE id = ? AND usuario_id = ?");
        $checkRut->execute([$rutinaId, $usuario['id']]);
        $rutActual = $checkRut->fetch();
        if (!$rutActual) {
            responderJSON(["error" => "Rutina no encontrada o sin permiso"], 403);
        }

        $diaSemana = $rutActual['dia_semana'];
        if (array_key_exists('dia_semana', $input) && $input['dia_semana'] !== null && $input['dia_semana'] !== '') {
            if (!is_numeric($input['dia_semana'])) {
                responderJSON(["error" => "Día de semana no válido"], 400);
            }
            $diaNum = (int)$input['dia_semana'];
            if ($diaNum < 1 || $diaNum > 7) {
                responderJSON(["error" => "El día de semana debe estar entre 1 y 7"], 400);
            }
            $diaSemana = $diaNum;
        }

        $ejerciciosOrdenados = $ejerciciosIn;
        usort($ejerciciosOrdenados, static function ($a, $b) {
            $ordA = is_array($a) && isset($a['orden']) && is_numeric($a['orden']) ? (int)$a['orden'] : PHP_INT_MAX;
            $ordB = is_array($b) && isset($b['orden']) && is_numeric($b['orden']) ? (int)$b['orden'] : PHP_INT_MAX;
            return $ordA <=> $ordB;
        });

        $itemsLimpios = [];
        $idsEjercicios = [];
        $ordenSeq = 1;
        foreach ($ejerciciosOrdenados as $item) {
            if (!is_array($item)) {
                responderJSON(["error" => "Elemento de ejercicio no válido"], 400);
            }
            $ejId = (isset($item['ejercicio_id']) && is_numeric($item['ejercicio_id'])) ? (int)$item['ejercicio_id'] : 0;
            $series = (isset($item['series_objetivo']) && is_numeric($item['series_objetivo'])) ? (int)$item['series_objetivo'] : 3;
            if ($ejId <= 0) {
                responderJSON(["error" => "ID de ejercicio inválido en la rutina"], 400);
            }
            if ($series < 1 || $series > 20) {
                responderJSON(["error" => "Series objetivo fuera de rango (1-20)"], 400);
            }

            $repsObj = null;
            if (array_key_exists('repeticiones_objetivo', $item) && $item['repeticiones_objetivo'] !== null && $item['repeticiones_objetivo'] !== '') {
                if (!is_numeric($item['repeticiones_objetivo'])) {
                    responderJSON(["error" => "Repeticiones objetivo inválidas"], 400);
                }
                $repsVal = (int)$item['repeticiones_objetivo'];
                if ($repsVal < 1 || $repsVal > 500) {
                    responderJSON(["error" => "Repeticiones objetivo fuera de rango (1-500)"], 400);
                }
                $repsObj = $repsVal;
            }

            $idsEjercicios[] = $ejId;
            $itemsLimpios[] = [
                'ejercicio_id' => $ejId,
                'series_objetivo' => $series,
                'repeticiones_objetivo' => $repsObj,
                'orden' => $ordenSeq++
            ];
        }

        if (!verificarEjerciciosPropios($pdo, $usuario['id'], $idsEjercicios)) {
            responderJSON(["error" => "Uno o más ejercicios no te pertenecen o no existen"], 403);
        }

        $conRepsObj = tieneColumnaRepeticionesObjetivo($pdo);

        try {
            $pdo->beginTransaction();

            $stmtUpdRut = $pdo->prepare("UPDATE rutinas SET nombre = ?, dia_semana = ? WHERE id = ? AND usuario_id = ?");
            $stmtUpdRut->execute([$nombre, $diaSemana, $rutinaId, $usuario['id']]);

            $stmtDelEj = $pdo->prepare("DELETE FROM rutina_ejercicios WHERE rutina_id = ?");
            $stmtDelEj->execute([$rutinaId]);

            if ($conRepsObj) {
                $stmtInsEj = $pdo->prepare("
                    INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, repeticiones_objetivo, descanso_segundos, orden)
                    VALUES (?, ?, ?, ?, 120, ?)
                ");
                foreach ($itemsLimpios as $it) {
                    $stmtInsEj->execute([$rutinaId, $it['ejercicio_id'], $it['series_objetivo'], $it['repeticiones_objetivo'], $it['orden']]);
                }
            } else {
                $stmtInsEj = $pdo->prepare("
                    INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, descanso_segundos, orden)
                    VALUES (?, ?, ?, 120, ?)
                ");
                foreach ($itemsLimpios as $it) {
                    $stmtInsEj->execute([$rutinaId, $it['ejercicio_id'], $it['series_objetivo'], $it['orden']]);
                }
            }

            $pdo->commit();
            responderJSON([
                "mensaje" => "Rutina actualizada",
                "id" => $rutinaId,
                "nombre" => $nombre,
                "dia_semana" => (int)$diaSemana
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            error_log("Error en actualizar_rutina: " . $e->getMessage());
            responderJSON(["error" => "No se pudo actualizar la rutina"], 500);
        }
    }

    if ($accion === 'eliminar_rutina') {
        $rutinaId = (int)($input['rutina_id'] ?? 0);
        $stmt = $pdo->prepare("DELETE FROM rutinas WHERE id = ? AND usuario_id = ?");
        $stmt->execute([$rutinaId, $usuario['id']]);
        responderJSON(["mensaje" => "Rutina eliminada"]);
    }

    if ($accion === 'cargar_plantilla_torso_pierna') {
        $stmtCount = $pdo->prepare("SELECT COUNT(*) FROM rutinas WHERE usuario_id = ?");
        $stmtCount->execute([$usuario['id']]);
        if ((int)$stmtCount->fetchColumn() > 0) {
            responderJSON(["mensaje" => "Ya tienes rutinas configuradas", "creadas" => 0]);
        }

        $plantilla = [
            [
                'dia' => 2,
                'nombre' => 'Torso A',
                'ejercicios' => [
                    ['Press de Banca', 'Pecho', 4],
                    ['Remo con Barra', 'Espalda', 4],
                    ['Press Militar', 'Hombro', 3],
                    ['Jalón al Pecho', 'Espalda', 3],
                    ['Curl de Bíceps con Barra', 'Brazo', 3]
                ]
            ],
            [
                'dia' => 4,
                'nombre' => 'Pierna A',
                'ejercicios' => [
                    ['Sentadilla Libre', 'Pierna', 4],
                    ['Peso Muerto Rumano', 'Pierna', 3],
                    ['Prensa de 45°', 'Pierna', 3],
                    ['Curl Femoral', 'Pierna', 3],
                    ['Elevación de Talones', 'Pierna', 3]
                ]
            ],
            [
                'dia' => 6,
                'nombre' => 'Torso B',
                'ejercicios' => [
                    ['Press Inclinado con Mancuernas', 'Pecho', 4],
                    ['Remo en Polea Baja', 'Espalda', 4],
                    ['Elevaciones Laterales', 'Hombro', 3],
                    ['Face Pull', 'Espalda', 3],
                    ['Extensión de Tríceps en Polea', 'Brazo', 3]
                ]
            ],
            [
                'dia' => 7,
                'nombre' => 'Pierna B',
                'ejercicios' => [
                    ['Hip Thrust', 'Pierna', 4],
                    ['Sentadilla Libre', 'Pierna', 3],
                    ['Extensión de Cuádriceps', 'Pierna', 3],
                    ['Curl Femoral', 'Pierna', 3],
                    ['Elevación de Talones', 'Pierna', 3]
                ]
            ]
        ];

        try {
            $pdo->beginTransaction();

            $stmtBuscarEj = $pdo->prepare("SELECT id FROM ejercicios WHERE LOWER(nombre) = LOWER(?) AND usuario_id = ? LIMIT 1");
            $stmtCrearEj = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?) RETURNING id");
            $stmtCrearRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, nombre, dia_semana) VALUES (?, ?, ?) RETURNING id");
            $stmtAsignar = $pdo->prepare("
                INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, descanso_segundos, orden)
                VALUES (?, ?, ?, 120, ?)
            ");

            foreach ($plantilla as $rut) {
                $stmtCrearRut->execute([$usuario['id'], $rut['nombre'], $rut['dia']]);
                $rutId = $stmtCrearRut->fetchColumn();
                $orden = 1;
                foreach ($rut['ejercicios'] as [$ejNombre, $grupo, $series]) {
                    $stmtBuscarEj->execute([$ejNombre, $usuario['id']]);
                    $ejId = $stmtBuscarEj->fetchColumn();
                    if (!$ejId) {
                        $stmtCrearEj->execute([$ejNombre, $grupo, $usuario['id']]);
                        $ejId = $stmtCrearEj->fetchColumn();
                    }
                    $stmtAsignar->execute([$rutId, $ejId, $series, $orden]);
                    $orden++;
                }
            }

            $pdo->commit();
            responderJSON(["mensaje" => "Plantilla Torso/Pierna cargada (4 rutinas)", "creadas" => 4], 201);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            responderJSON(["error" => "No se pudo cargar la plantilla base"], 500);
        }
    }

    if ($accion === 'quitar_ejercicio') {
        $asignacionId = (int)($input['asignacion_id'] ?? 0);
        $stmt = $pdo->prepare("
            DELETE FROM rutina_ejercicios 
            WHERE id = ? AND rutina_id IN (SELECT id FROM rutinas WHERE usuario_id = ?)
        ");
        $stmt->execute([$asignacionId, $usuario['id']]);
        responderJSON(["mensaje" => "Ejercicio quitado de la rutina"]);
    }
}

responderJSON(["error" => "Acción no válida"], 400);
?>