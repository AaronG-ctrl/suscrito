# SUSCRITO — PLANTILLAS OFICIALES DE WHATSAPP CLOUD API (META)

> Archivo de referencia para registrar en Meta WhatsApp Manager (Categoría: **UTILITY / UTILIDAD**) e implementar en `lib/whatsapp/templates.ts`.
> Tono de marca: Cálido, humano, profesional y sin amarres ("Tu hogar en piloto automático").

---

## 1. `suscrito_confirmacion_t24h`
* **Disparador (Trigger):** Vercel Cron a T-24h (ej. jueves 08:00 AM) cuando la orden pasa a `PENDIENTE_CONFIRMACION`.
* **Variables:**
  * `{{1}}`: Nombre del cliente (`users.full_name`)
  * `{{2}}`: Cantidad y producto (ej. `3 botellones de 20L`)
  * `{{3}}`: Día y bloque horario (ej. `mañana viernes entre 8:00 y 11:00 AM`)
  * `{{4}}`: Total en USD (`orders.total_amount_usd`)
  * `{{5}}`: Total en Bs. calculado con `system_config.tasa_bcv_bs`
  * `{{6}}`: URL directa de pago/edición (`https://suscrito.com/cliente/pagar/[id]`)

```text
¡Hola {{1}}! 👋 Tu hogar sigue en piloto automático.

Mañana toca tu recarga programada de *{{2}}* ({{3}}).

💳 *Total:* ${{4}} USD (o Bs. {{5}} a tasa del día).
⏰ *Hora límite para confirmar:* Hoy a las 8:00 PM.

Confirma y reporta tu pago, edita tu carrito o salta esta semana en 1 clic aquí (sin amarres):
{{6}}
```

---

## 2. `suscrito_pago_aprobado`
* **Disparador (Trigger):** Admin aprueba el comprobante y la orden pasa a `CONFIRMADO_PAGADO`.
* **Variables:**
  * `{{1}}`: Nombre del cliente
  * `{{2}}`: Día y bloque horario (ej. `viernes de 8:00 a 11:00 AM`)
  * `{{3}}`: Cantidad de envases vacíos a tener listos (`orders.bottles_delivered`)

```text
¡Listo, {{1}}! ✅ Recibimos y aprobamos tu pago.

Tu entrega está confirmada para el *{{2}}*. 
Recuerda tener tus *{{3}} envases vacíos* a la mano para el intercambio rápido.

Cuando tu comprador salga en ruta, te enviaremos su nombre, foto, placa y tu PIN de entrega. ¡Gracias por confiar en Suscrito!
```

---

## 3. `suscrito_en_camino`
* **Disparador (Trigger):** El comprador inicia el reparto y la orden pasa a `EN_RUTA`.
* **Variables:**
  * `{{1}}`: Nombre del cliente
  * `{{2}}`: Nombre completo del comprador (`users.full_name`)
  * `{{3}}`: Modelo y placa del vehículo (`vehicle_model` + `vehicle_plate`)
  * `{{4}}`: PIN de entrega de 4 dígitos (`orders.delivery_pin`)

```text
¡Tu pedido va en camino, {{1}}! 🚗💧

Tu comprador asignado hoy es *{{2}}* (Vehículo: {{3}}).

🔐 *Tu PIN de entrega:* *{{4}}*
(Por tu seguridad, entrega este código solo cuando recibas tus botellones sellados).
```

---

## 4. `suscrito_entregado`
* **Disparador (Trigger):** El comprador ingresa el PIN correcto y la orden pasa a `ENTREGADO`.
* **Variables:**
  * `{{1}}`: Nombre del cliente
  * `{{2}}`: Cantidad de botellones entregados (`orders.bottles_delivered`)
  * `{{3}}`: Cantidad de envases vacíos recogidos (`orders.bottles_returned`)
  * `{{4}}`: Fecha de la próxima recarga programada (`subscriptions.next_run_date`)

```text
¡Entrega completada, {{1}}! ✅

📦 Recibiste: {{2}} botellones sellados.
🔄 Envases vacíos recogidos: {{3}}.
📅 Próxima tanda programada: {{4}}.

¡Que disfrutes tu semana sin preocuparte por el agua! — Equipo Suscrito.
```

---

## 5. `suscrito_cliente_ausente`
* **Disparador (Trigger):** El comprador espera 10 minutos sin respuesta, sube foto de fachada y marca la orden como `AUSENTE`.
* **Variables:**
  * `{{1}}`: Nombre del cliente
  * `{{2}}`: Próximo bloque disponible (ej. `martes 8:00 a 11:00 AM`)
  * `{{3}}`: Costo únicamente del reenvío en USD (`orders.shopper_fee_usd`)
  * `{{4}}`: URL del panel del cliente (`https://suscrito.com/cliente/dashboard`)

```text
Hola {{1}}, pasamos hoy en tu bloque horario pero no logramos ubicarte en la dirección (dejamos registro fotográfico en tu panel).

Tu agua sigue segura y ya reprogramamos tu entrega para el *{{2}}*. Para cubrir el traslado adicional del comprador, solo se aplicará el cargo de envío (${{3}} USD).

Puedes revisar el detalle o ajustar tu horario aquí:
{{4}}
```