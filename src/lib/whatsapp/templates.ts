import type { WhatsAppTemplateName } from "@/types/domain";

const TEMPLATE_BODIES: Record<WhatsAppTemplateName, string> = {
  suscrito_confirmacion_t24h: [
    "Hola {{1}}, tus botellones de agua siguen en piloto automático con Suscrito.",
    "",
    "Mañana toca tu recarga programada de *{{2}}* ({{3}}).",
    "",
    "- *Total:* ${{4}} USD (o Bs. {{5}} a tasa BCV del día).",
    "- *Hora límite para confirmar:* Hoy a las 8:00 PM.",
    "- *Métodos:* Pago Móvil o Binance.",
    "",
    "Confirma, ajusta tu pedido o salta esta semana en 1 clic aquí (sin amarres):",
    "{{6}}",
  ].join("\n"),

  suscrito_pago_aprobado: [
    "Listo, {{1}}. Confirmamos y aprobamos tu pago.",
    "",
    "Tu entrega está programada para el *{{2}}*.",
    "Recuerda tener tus *{{3}} envases vacíos* a la mano para el intercambio rápido.",
    "",
    "Cuando tu comprador salga en ruta, te enviaremos su nombre, vehículo, placa y tu PIN de entrega.",
  ].join("\n"),

  suscrito_en_camino: [
    "Tu pedido va en camino, {{1}}.",
    "",
    "Tu comprador asignado hoy es *{{2}}* (Vehículo: {{3}}).",
    "",
    "*Tu PIN de entrega:* *{{4}}*",
    "(Por tu seguridad, entrega este código solo cuando recibas tus botellones sellados).",
  ].join("\n"),

  suscrito_entregado: [
    "Entrega completada, {{1}}.",
    "",
    "- Botellones sellados recibidos: {{2}}",
    "- Envases vacíos recogidos: {{3}}",
    "- Próxima recarga programada: {{4}}",
    "",
    "Que disfrutes tu semana sin preocuparte por el agua. — Equipo Suscrito.",
  ].join("\n"),

  suscrito_cliente_ausente: [
    "Hola {{1}}, pasamos hoy en tu bloque horario pero no logramos ubicarte en la dirección (dejamos registro fotográfico en tu panel).",
    "",
    "Tu agua sigue segura y ya reprogramamos tu entrega para el *{{2}}*. Para cubrir el traslado adicional del comprador, solo se aplicará el cargo de envío (${{3}} USD).",
    "",
    "Puedes revisar el detalle o ajustar tu horario aquí:",
    "{{4}}",
  ].join("\n"),
};

export function renderWhatsAppTemplate(
  templateName: WhatsAppTemplateName,
  variables: Array<string | number>
): {
  messageText: string;
  parameters: Array<{ type: "text"; text: string }>;
} {
  const raw = TEMPLATE_BODIES[templateName];
  const stringVars = variables.map((v) => String(v));

  let messageText = raw;
  stringVars.forEach((val, idx) => {
    const token = `{{${idx + 1}}}`;
    messageText = messageText.split(token).join(val);
  });

  const parameters = stringVars.map((text) => ({
    type: "text" as const,
    text,
  }));

  return { messageText, parameters };
}
