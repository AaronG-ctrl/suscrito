-- Fix infinite RLS recursion between public.orders and public.routes.
-- Previously:
--   - public.orders policies ("Comprador gestiona pedidos de su ruta",
--     "Comprador actualiza entrega de su ruta") queried public.routes.
--   - public.routes policy ("Cliente ve ubicacion de su ruta activa") queried public.orders.
-- Postgres evaluates all permissive policies on a table, causing a circular
-- dependency ("infinite recursion detected in policy for relation \"orders\"").
--
-- Break the cycle with SECURITY DEFINER helpers in the non-exposed `private`
-- schema that explicitly check `(select auth.uid())`.

CREATE SCHEMA IF NOT EXISTS private;

GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_route_shopper(p_route_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.routes r
    WHERE r.id = p_route_id
      AND r.shopper_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.client_has_active_order_on_route(p_route_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.route_id = p_route_id
      AND o.client_id = (SELECT auth.uid())
      AND o.status = 'EN_RUTA'::text
  );
$$;

REVOKE ALL ON FUNCTION private.is_route_shopper(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.client_has_active_order_on_route(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_route_shopper(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.client_has_active_order_on_route(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Comprador gestiona pedidos de su ruta" ON public.orders;
CREATE POLICY "Comprador gestiona pedidos de su ruta"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_route_shopper(route_id)));

DROP POLICY IF EXISTS "Comprador actualiza entrega de su ruta" ON public.orders;
CREATE POLICY "Comprador actualiza entrega de su ruta"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_route_shopper(route_id)))
  WITH CHECK ((SELECT private.is_route_shopper(route_id)));

DROP POLICY IF EXISTS "Cliente ve ubicacion de su ruta activa" ON public.routes;
CREATE POLICY "Cliente ve ubicacion de su ruta activa"
  ON public.routes
  FOR SELECT
  TO authenticated
  USING (
    status = 'en_ruta'::text
    AND (SELECT private.client_has_active_order_on_route(id))
  );
