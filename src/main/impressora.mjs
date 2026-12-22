import { nt } from './traduzir.mjs';
// Página Impressora 3D, trazida do mordomo (PainelImpressora): a impressão em andamento nas impressoras Bambu Lab da
// central (integração ha-bambulab, em modo LAN). Nada de nome fixo: cada impressora é achada pelo registro da
// central (plataforma bambu_lab) e cada valor pelo fim do unique_id (<serial>_<chave>), que não muda com o idioma.
// As bandejas do AMS são outro aparelho: <tipo>_<serial>_AMS_<serial do AMS>_tray_<n>.
//
// Pausar, continuar e parar só aparecem quando a central tem os botões e eles estão disponíveis: o firmware da
// Bambu só aceita esses comandos de fora em alguns modos (o mordomo não os tinha por isso).

export const PLATAFORMA = 'bambu_lab';

export const STATUS = {
  running: 'imprimindo',
  prepare: 'preparando',
  pause: 'pausada',
  finish: 'terminou',
  failed: 'falhou',
  idle: 'parada',
  slicing: 'fatiando',
  init: 'iniciando',
  offline: 'desligada',
  unavailable: 'desligada',
};
const ATIVA = new Set(['running', 'prepare', 'pause']);
const VELOCIDADE = { silent: 'silencioso', standard: nt('padrão'), sport: 'esporte', ludicrous: nt('máxima') };

// A fase (sensor stage), na tradução pt-BR da própria integração (translations/pt-br.json, entity.sensor.stage).
const FASES = {
  offline: nt('Off-line'),
  printing: nt('Imprimindo'),
  auto_bed_leveling: nt('Nivelamento automático da mesa'),
  heatbed_preheating: nt('Pré-aquecimento da mesa térmica'),
  sweeping_xy_mech_mode: nt('Modo mecânico de varredura XY'),
  changing_filament: nt('Troca de filamento'),
  "m400_pause": nt('Pausa do M400'),
  paused_filament_runout: nt('Pausado devido ao fim do filamento'),
  heating_hotend: nt('Hotend aquecendo'),
  calibrating_extrusion: nt('Calibrando extrusão'),
  scanning_bed_surface: nt('Scaneando superfície da mesa'),
  inspecting_first_layer: nt('Inspecionando a primeira camada'),
  identifying_build_plate_type: nt('Identificando o tipo de placa de construção'),
  calibrating_micro_lidar: nt('Calibrando micro lidar'),
  homing_toolhead: nt('Movendo cabeça para home'),
  cleaning_nozzle_tip: nt('Limpando ponta do bico'),
  checking_extruder_temperature: nt('Verificando a temperatura da extrusora'),
  paused_user: nt('A impressão foi pausada pelo usuário'),
  paused_front_cover_falling: nt('Pausa na queda da tampa frontal'),
  calibrating_extrusion_flow: nt('Calibrando o fluxo de extrusão'),
  paused_nozzle_temperature_malfunction: nt('Pausado devido a mau funcionamento da temperatura do bico'),
  paused_heat_bed_temperature_malfunction: nt('Pausado devido a mau funcionamento da temperatura da mesa de aquecimento'),
  filament_unloading: nt('Descarregando de filamento'),
  paused_skipped_step: nt('Pausado devido a etapas puladas'),
  filament_loading: nt('Carregando de filamento'),
  calibrating_motor_noise: nt('Calibrando o ruído do motor'),
  paused_ams_lost: nt('Pausado devido à perda do AMS'),
  paused_low_fan_speed_heat_break: nt('Pausado devido à baixa velocidade do ventilador com quebra de calor'),
  paused_chamber_temperature_control_error: nt('Pausado devido a erro de controle de temperatura da câmara'),
  cooling_chamber: nt('Câmara de resfriamento'),
  paused_user_gcode: nt('Pausado pela instrução de pausa do gcode adicionada pelo usuário'),
  motor_noise_showoff: nt('Exibição de ruído do motor'),
  paused_nozzle_filament_covered_detected: nt('Pausado devido ao filamento do bico coberto detectado'),
  paused_cutter_error: nt('Pausado devido a erro no cortador'),
  paused_first_layer_error: nt('Pausado devido a erro na primeira camada'),
  paused_nozzle_clog: nt('Pausado devido ao entupimento do bico'),
  idle: nt('Parado'),
  check_absolute_accuracy_before_calibration: nt('Verifique a precisão absoluta da impressora antes da calibração'),
  absolute_accuracy_calibration: nt('Calibração de precisão absoluta'),
  check_absolute_accuracy_after_calibration: nt('Verifique a precisão absoluta da impressora após a calibração'),
  calibrate_nozzle_offset: nt('Calibração de deslocamento do bico'),
  bed_level_high_temperature: nt('Nivelamento de cama automática de alta temperatura'),
  check_quick_release: nt('Verificação automática: alavanca de liberação rápida'),
  check_door_and_cover: nt('Verificação automática: porta e tampa superior'),
  laser_calibration: nt('Calibração a laser'),
  check_plaform: nt('Verificação automática: plataforma'),
  check_birdeye_camera_position: nt('Verificação automática: Posição da câmera Birdeye'),
  calibrate_birdeye_camera: nt('Calibre a câmera Birdeye'),
  "bed_level_phase_1": nt('Nivelamento da cama automática - Fase 1'),
  "bed_level_phase_2": nt('Nivelamento da cama automática - Fase 2'),
  heating_chamber: nt('Câmara de aquecimento'),
  heated_bedcooling: nt('Refriamento da cama aquecida'),
  print_calibration_lines: nt('Linhas de calibração de impressão'),
  check_material: nt('Verificação automática: material'),
  calibrating_live_view_camera: nt('Calibração da câmera Live View'),
  waiting_for_heatbed_temperature: nt('Aguardando que a cama térmica atinja a temperatura desejada'),
  check_material_position: nt('Verificação automática: posição do material'),
  calibrating_cutter_model_offset: nt('Calibração de deslocamento do módulo cortador'),
  measuring_surface: nt('Superfície de medição'),
  thermal_preconditioning: nt('Pré-condicionamento térmico para otimização da primeira camada'),
  homing_blade_holder: nt('Suporte de lâmina de retorno'),
  calibrating_camera_offset: nt('Calibrando o deslocamento da câmera'),
  calibrating_blade_holder_position: nt('Calibrando a posição do suporte da lâmina'),
  hotend_pick_place_test: nt('Teste de escolha e colocação de Hotend'),
  waiting_chamber_temperature_equalize: nt('Aguardando que a temperatura da câmara se equalize'),
  preparing_hotend: nt('Preparando hotend'),
  calibrating_detection_nozzle_clumping: nt('Calibrando a posição de detecção de aglomeração de bico'),
  purifying_chamber_air: nt('Purificar o ar da câmara'),
  preparing_ams: nt('Preparando AMS'),
  measuring_rotary_attachment: nt('Medição de acessório rotativo'),
  moving_toolhead_above_purge_chute: nt('Movendo o cabeçote acima da calha de purga'),
  cooling_nozzle: nt('Bocal de resfriamento'),
  moving_toolhead_to_center_of_heatbed: nt('Movendo o cabeçote para o centro da base térmica'),
  active_arc_fitting: nt('Ajuste de arco ativo'),
  hotend_type_detection: nt('Detecção de tipo de hotend'),
  build_plate_alignment_detection: nt('Detecção de alinhamento de placa de construção'),
  heatbed_surface_foreign_object_detection: nt('Detecção de objetos estranhos na superfície do colchão térmico'),
  heatbed_underside_foreign_object_detection: nt('Detecção de objetos estranhos na parte inferior da cama térmica'),
  pre_extrusion_before_printing: nt('Pré-extrusão antes da impressão'),
  heatbed_stabilizing: nt('Cama térmica estabilizadora'),
};

// "lich_king_cat_helm_v2(3).gcode" -> "lich king cat helm v2"
export const nomeDaPeca = (bruto) => String(bruto ?? '').replace(/\.(gcode|3mf)$/i, '').replace(/\(\d+\)$/, '').replace(/_/g, ' ').trim();
const SEM = new Set(['unavailable', 'unknown', '', 'none', nt('None')]);
const numero = (s) => (s == null || SEM.has(String(s)) ? null : Number.isFinite(Number(s)) ? Number(s) : null);

// Cada entidade da Bambu -> o sensor de status da impressora dela (o "vigia"): a impressora entra em Dispositivos
// como um aparelho só (o vigia), e a permissão dele vale para tudo nela (a luz, os botões, a câmera, o AMS).
export function vigiasDe(registro) {
  const daBambu = (registro || []).filter((r) => r.platform === PLATAFORMA);
  const mapa = new Map();
  for (const st of daBambu.filter((r) => r.entity_id.startsWith('sensor.') && String(r.unique_id).endsWith('_print_status'))) {
    const serial = String(st.unique_id).slice(0, -'_print_status'.length);
    for (const r of daBambu) if ((st.device_id && r.device_id === st.device_id) || String(r.unique_id).includes(`_${serial}_AMS_`) || String(r.unique_id).startsWith(`${serial}_`)) mapa.set(r.entity_id, st.entity_id);
  }
  return mapa;
}
// A posição da bandeja como a Bambu mostra: AMS 1 = A, 2 = B...; o AMS HT (índice 128 em diante) vira HT-A, HT-B.
export function posicaoDaBandeja(indice, n) {
  const letra = (i) => (i >= 1 && i <= 26 ? String.fromCharCode(64 + i) : String(i));
  if (indice >= 128) return `HT-${letra(indice - 127)}`;
  return `${letra(indice)}${n}`;
}
// O estado da impressora para o bloco de Dispositivos: "imprimindo" e a porcentagem.
export const resumoDaImpressora = (status, progresso) => ({ status: STATUS[status] || status, pct: ['running', 'pause', 'prepare'].includes(status) && Number.isFinite(Number(progresso)) ? Math.round(Number(progresso)) : null });

// registro: as entidades da central (config/entity_registry/list); estado(id): o estado atual; aparelho(id): o
// aparelho (nome). Devolve [{ id, nome, ... }] uma por impressora, com o que a tela mostra.
export function impressorasDe(registro, estado, aparelho = () => null) {
  const daBambu = (registro || []).filter((r) => r.platform === PLATAFORMA && !r.disabled_by);
  // A impressora: o aparelho com o sensor print_status. O serial é o começo do unique_id dele.
  const status = daBambu.filter((r) => r.entity_id.startsWith('sensor.') && String(r.unique_id).endsWith('_print_status'));
  return status.map((st) => {
    const serial = String(st.unique_id).slice(0, -'_print_status'.length);
    const doAparelho = daBambu.filter((r) => r.device_id === st.device_id);
    const por = (dominio, chave) => doAparelho.find((r) => r.entity_id.startsWith(dominio + '.') && r.unique_id === `${serial}_${chave}`)?.entity_id || null;
    const valor = (chave) => {
      const id = por('sensor', chave);
      return id ? estado(id) : null;
    };
    const s = (chave) => valor(chave)?.state ?? null;
    const st0 = s('print_status') || 'unavailable';
    const online = estado(por('binary_sensor', 'online'))?.state;
    const resta = valor('remaining_time');
    const restaMin = numero(resta?.state) == null ? null : Math.round(numero(resta.state) * (/^h/.test(resta.attributes?.unit_of_measurement || 'min') ? 60 : 1));
    const fim = Date.parse(s('end_time') || '') || null;
    const luzId = por('light', 'chamber_light') || por('light', 'camera_light');
    const camera = por('camera', 'camera') || doAparelho.find((r) => r.entity_id.startsWith('camera.'))?.entity_id || null;
    const botao = (chave) => {
      const id = por('button', chave);
      return id && (estado(id)?.state ?? 'unavailable') !== 'unavailable' ? id : null; // botão nunca apertado fica "unknown"
    };
    // As bandejas de todos os AMS desta impressora, na ordem (AMS e bandeja), com a posição como no visor (A1 a A4,
    // B1...): a central chama o aparelho do AMS de "<modelo>_<série>_AMS_<índice + 1>" (AMS HT: índice 128 em diante).
    const indiceDoAms = (r) => {
      const m = /_AMS_(\d+)$/.exec(String(aparelho(r.device_id)?.name || ''));
      return m ? Number(m[1]) : null;
    };
    const bandejas0 = daBambu
      .filter((r) => r.entity_id.startsWith('sensor.') && String(r.unique_id).includes(`_${serial}_AMS_`) && /_tray_\d+$/.test(String(r.unique_id)))
      .map((r) => {
        const e = estado(r.entity_id);
        const a = e?.attributes || {};
        const vazia = a.empty === true || SEM.has(String(e?.state ?? ''));
        return {
          id: r.entity_id,
          ams: String(r.unique_id).split('_AMS_')[1].split('_tray_')[0],
          indice: indiceDoAms(r),
          n: Number(String(r.unique_id).split('_tray_')[1]) || 0,
          vazia,
          ativa: a.active === true,
          nome: vazia ? '' : String(a.name || e?.state || '').replace(/^Bambu\s+/, ''),
          tipo: vazia ? '' : String(a.type || ''),
          cor: /^#[0-9a-f]{6}/i.test(String(a.color || '')) ? String(a.color).slice(0, 7) : null,
          resta: numero(a.remain) != null && a.remain_enabled !== false && Number(a.remain) >= 0 ? Number(a.remain) : null,
        };
      })
      .sort((a, b) => (a.indice ?? 999) - (b.indice ?? 999) || a.ams.localeCompare(b.ams) || a.n - b.n);
    // Sem o índice (nome trocado na central): a ordem dos AMS dá a letra.
    const ordem = [...new Set(bandejas0.map((b) => b.ams))];
    const bandejas = bandejas0.map(({ indice, ...b }) => ({ ...b, posicao: posicaoDaBandeja(indice ?? ordem.indexOf(b.ams) + 1, b.n) }));
    const fase = s('stage');
    return {
      id: st.device_id || serial,
      nome: aparelho(st.device_id)?.name_by_user || aparelho(st.device_id)?.name || 'Impressora 3D',
      vigia: st.entity_id, // para as permissões: quem não vê este sensor não vê a impressora
      status: st0,
      statusTexto: STATUS[st0] || st0,
      ativa: ATIVA.has(st0),
      online: online == null ? !SEM.has(st0) && st0 !== 'offline' : online === 'on',
      peca: nomeDaPeca(s('subtask_name') || s('gcode_file')),
      progresso: Math.max(0, Math.min(100, numero(s('print_progress')) ?? 0)),
      fim,
      restaMin,
      camada: numero(s('current_layer')),
      camadas: numero(s('total_layers')),
      fase: fase && !SEM.has(fase) && fase !== 'printing' && fase !== 'idle' ? FASES[fase] || fase : null,
      bico: numero(s('nozzle_temp')),
      bicoAlvo: numero(s('target_nozzle_temp')),
      mesa: numero(s('bed_temp')),
      mesaAlvo: numero(s('target_bed_temp')),
      camara: numero(s('chamber_temp')),
      ventoinha: numero(s('cooling_fan_speed')),
      velocidade: VELOCIDADE[s('speed_profile')] || (SEM.has(String(s('speed_profile') ?? '')) ? null : s('speed_profile')),
      camera,
      luz: luzId ? { id: luzId, acesa: estado(luzId)?.state === 'on', disponivel: !SEM.has(String(estado(luzId)?.state ?? 'unavailable')) } : null,
      botoes: { pausar: botao('pause'), continuar: botao('resume'), parar: botao('stop') },
      bandejas,
    };
  });
}
