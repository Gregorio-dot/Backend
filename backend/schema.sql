CREATE TABLE IF NOT EXISTS public.usuarios (
    id UUID PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    usuario VARCHAR(30) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_login TIMESTAMP WITH TIME ZONE
);


CREATE TABLE IF NOT EXISTS public.productos (
    id UUID PRIMARY KEY,
    usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    nombre VARCHAR(200) NOT NULL,
    precio INTEGER NOT NULL,
    categoria VARCHAR(50) NOT NULL,
    descripcion TEXT NOT NULL,
    stock INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS public.ventas (
    id UUID PRIMARY KEY,
    comprador_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    total INTEGER NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'completada',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS public.venta_detalles (
    id UUID PRIMARY KEY,
    venta_id UUID NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
    producto_id UUID NOT NULL REFERENCES public.productos(id) ON DELETE RESTRICT,
    vendedor_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    cantidad INTEGER NOT NULL,
    precio_unitario INTEGER NOT NULL
);


CREATE TABLE IF NOT EXISTS public.mensajes (
    id UUID PRIMARY KEY,
    emisor_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    receptor_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    asunto VARCHAR(150) NOT NULL,
    contenido TEXT NOT NULL,
    leido BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS public.tokens_invalidados (
    jti VARCHAR(255) PRIMARY KEY,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.login_intentos (
    id UUID PRIMARY KEY,
    usuario VARCHAR(255) NOT NULL,
    ip VARCHAR(45) NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    exitoso BOOLEAN NOT NULL
);




CREATE INDEX IF NOT EXISTS idx_productos_usuario_id ON public.productos(usuario_id);
CREATE INDEX IF NOT EXISTS idx_ventas_comprador_id ON public.ventas(comprador_id);
CREATE INDEX IF NOT EXISTS idx_venta_detalles_venta_id ON public.venta_detalles(venta_id);
CREATE INDEX IF NOT EXISTS idx_venta_detalles_vendedor_id ON public.venta_detalles(vendedor_id);
CREATE INDEX IF NOT EXISTS idx_mensajes_receptor_id ON public.mensajes(receptor_id);
CREATE INDEX IF NOT EXISTS idx_mensajes_emisor_id ON public.mensajes(emisor_id);





