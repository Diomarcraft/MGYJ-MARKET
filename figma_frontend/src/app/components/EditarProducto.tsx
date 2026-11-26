import { motion } from "motion/react";
import { CamposPaquete, paqueteVacio, paqueteDesde, paquetePayload, type PaqueteForm } from "./CamposPaquete";
import { ArrowLeft, Upload, X } from "lucide-react";
import { useState } from "react";
import { useProducts, useProduct, type Producto } from "../context/ProductContext";
import { EspecificacionesEditor, validateSpecs, emptySpec, type Spec } from "./EspecificacionesTecnicas";
import { optimizarImagen } from "../../lib/imagenes";
import { EditorVariantes, variantesDesdeProducto, variantesPayload, problemaVariantes, stockTotal, type VariantesForm } from "./EditorVariantes";
import { BarraPagina } from "./BarraPagina";
import { AsistenteIA, combinarSpecs, type SugerenciaIA } from "./AsistenteIA";

interface EditarProductoProps {
  onNavigate: (view: string) => void;
  productId: number;
}

const CATEGORIAS = [
  { value: "electronica", label: "Electrónica" },
  { value: "ropa", label: "Ropa" },
  { value: "hogar", label: "Hogar" },
  { value: "deportes", label: "Deportes" },
  { value: "juguetes", label: "Juguetes" },
  { value: "libros", label: "Libros" },
  { value: "alimentos", label: "Alimentos" },
  { value: "otros", label: "Otros" },
];

// Carga el producto desde el servidor y luego muestra el formulario
// (el formulario necesita los datos para llenar sus campos iniciales).
export function EditarProducto({ onNavigate, productId }: EditarProductoProps) {
  const { product, loading } = useProduct(productId);
  if (!product && loading) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Cargando producto...</p>
      </div>
    );
  }
  return <EditarProductoForm onNavigate={onNavigate} producto={product ?? undefined} />;
}

function EditarProductoForm({ onNavigate, producto }: { onNavigate: (view: string) => void; producto?: Producto }) {
  const { updateProduct } = useProducts();

  const [nombre, setNombre] = useState(producto?.name ?? "");
  const [descripcion, setDescripcion] = useState(producto?.description ?? "");
  const [precio, setPrecio] = useState(producto?.price?.toString() ?? "");
  const [cantidad, setCantidad] = useState(String(producto?.stock ?? 1));
  const [variantes, setVariantes] = useState<VariantesForm>(() => variantesDesdeProducto(producto?.variants));
  const [categoria, setCategoria] = useState(producto?.category ?? "");
  const [paquete, setPaquete] = useState<PaqueteForm>(() => paqueteDesde(producto?.paquete));
  const [ubicacion, setUbicacion] = useState(producto?.location ?? "");
  const [imagenes, setImagenes] = useState<string[]>(producto?.images ?? (producto?.image ? [producto.image] : []));
  // Se cargan TODAS las especificaciones guardadas (hasta 10) para
  // poder modificarlas, eliminarlas o agregar más.
  const [specs, setSpecs] = useState<Spec[]>(
    producto?.specifications?.length ? producto.specifications.map((s) => ({ ...s })) : [emptySpec()]
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  if (!producto) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-foreground mb-4">Producto no encontrado</h2>
          <button
            onClick={() => onNavigate("mis-productos")}
            className="px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl"
          >
            Volver a mis productos
          </button>
        </div>
      </div>
    );
  }

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const remaining = 5 - imagenes.length;
    Array.from(files)
      .slice(0, remaining)
      .forEach((file) => {
        optimizarImagen(file).then((result) => setImagenes((prev) => (prev.length >= 5 ? prev : [...prev, result])));
      });
  };

  const removeImage = (index: number) => {
    setImagenes((prev) => prev.filter((_, i) => i !== index));
  };

  const aplicarSugerencia = (s: SugerenciaIA) => {
    setNombre(s.name);
    setDescripcion(s.description);
    if (CATEGORIAS.some((c) => c.value === s.category)) setCategoria(s.category);
    setSpecs((prev) => combinarSpecs(prev, s.specifications));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!nombre.trim() || !descripcion.trim() || !precio || !categoria) {
      setError("Por favor completa todos los campos obligatorios.");
      return;
    }
    if (imagenes.length === 0) {
      setError("Agrega al menos una imagen.");
      return;
    }

    const errorVariantes = problemaVariantes(variantes);
    if (errorVariantes) {
      setError(errorVariantes);
      return;
    }
    const stock = variantes.activo ? stockTotal(variantes) : Number(cantidad);
    if (!variantes.activo && (cantidad === "" || !Number.isInteger(stock) || stock < 0 || stock > 9999)) {
      setError("La cantidad disponible debe ser un número entero entre 0 y 9999.");
      return;
    }

    const { valid: validSpecs, error: specsError } = validateSpecs(specs);
    if (specsError) {
      setError(specsError);
      return;
    }

    const paquetePayloadValue = paquetePayload(paquete);
    if (typeof paquetePayloadValue === "string") {
      setError(paquetePayloadValue);
      return;
    }

    setIsLoading(true);

    try {
      await updateProduct(producto.id, {
        name: nombre.trim(),
        description: descripcion.trim(),
        price: parseFloat(precio),
        stock,
        category: categoria,
        location: ubicacion.trim() || "Colombia",
        paquete: paquetePayloadValue,
        image: imagenes[0],
        images: imagenes,
        specifications: validSpecs,
        // null = el producto deja de tener talla/color.
        variants: variantesPayload(variantes),
      });
      onNavigate("mis-productos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el producto. Intenta de nuevo.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-8">
          <button aria-label="Volver"
            onClick={() => onNavigate("mis-productos")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-foreground">Editar Producto</h1>
            <p className="text-sm text-muted-foreground">Actualiza la información de tu producto</p>
          </div>
        </div>

        <motion.form
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl shadow-lg p-8 border border-border space-y-6"
        >
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="nombre" className="block text-foreground mb-2 text-sm font-medium">
              Nombre del producto *
            </label>
            <input
              id="nombre"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
              className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="categoria" className="block text-foreground mb-2 text-sm font-medium">
                Categoría *
              </label>
              <select
                id="categoria"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                required
                className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
              >
                <option value="">Seleccionar categoría</option>
                {CATEGORIAS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="precio" className="block text-foreground mb-2 text-sm font-medium">
                Precio (COP) *
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                  $
                </span>
                <input
                  id="precio"
                  type="number"
                  min="0"
                  step="100"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                  required
                  className="w-full pl-8 pr-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="cantidad" className="block text-foreground mb-2 text-sm font-medium">
                Cantidad disponible *
              </label>
              <input
                id="cantidad"
                type="number"
                min="0"
                max="9999"
                step="1"
                value={variantes.activo ? String(stockTotal(variantes)) : cantidad}
                onChange={(e) => setCantidad(e.target.value.replace(/[^0-9]/g, ""))}
                disabled={variantes.activo}
                required
                placeholder="1"
                className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
              />
              <p className="text-xs text-muted-foreground mt-1">Pon 0 si por ahora no tienes unidades: el producto se mostrará como agotado.</p>
            </div>

            <div>
              <label htmlFor="ubicacion" className="block text-foreground mb-2 text-sm font-medium">
                Ubicación
              </label>
              <input
                id="ubicacion"
                type="text"
                value={ubicacion}
                onChange={(e) => setUbicacion(e.target.value)}
                placeholder="Ej: Bogotá, Medellín, Cali..."
                className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
              />
            </div>
          </div>

          <CamposPaquete value={paquete} onChange={setPaquete} />

          <div>
            <label htmlFor="descripcion" className="block text-foreground mb-2 text-sm font-medium">
              Descripción *
            </label>
            <textarea
              id="descripcion"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              required
              rows={5}
              className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all resize-none"
            />
          </div>

          {/* Especificaciones (máximo 10) */}
          <EditorVariantes value={variantes} onChange={setVariantes} />

          <EspecificacionesEditor specs={specs} onChange={setSpecs} />

          {/* Imágenes */}
          <div>
            <label className="block text-foreground mb-2 text-sm font-medium">
              Imágenes del producto (máximo 5)
            </label>
            <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
              {imagenes.map((img, index) => (
                <div
                  key={index}
                  className="relative aspect-square bg-muted rounded-xl overflow-hidden"
                >
                  <img
                    src={img}
                    alt={`Imagen ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label={`Quitar imagen ${index + 1}`}
                    className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full hover:bg-red-600 shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  {index === 0 && (
                    <span className="absolute bottom-1 left-1 text-xs bg-[#1a2e5a] text-white px-1.5 py-0.5 rounded">
                      Principal
                    </span>
                  )}
                </div>
              ))}

              {imagenes.length < 5 && (
                <label className="aspect-square bg-muted rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center cursor-pointer hover:bg-accent transition-colors">
                  <Upload className="w-7 h-7 text-muted-foreground mb-1" />
                  <span className="text-xs text-muted-foreground text-center px-2">
                    Subir imagen
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <AsistenteIA nombre={nombre} categoria={categoria} imagenes={imagenes} onAplicar={aplicarSugerencia} />

          <div className="flex gap-4 pt-2">
            <motion.button
              type="button"
              onClick={() => onNavigate("mis-productos")}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="flex-1 px-6 py-3 border border-border rounded-xl hover:bg-muted transition-colors"
            >
              Cancelar
            </motion.button>

            <motion.button
              type="submit"
              disabled={isLoading}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="flex-1 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all disabled:opacity-50"
            >
              {isLoading ? "Guardando..." : "Guardar Cambios"}
            </motion.button>
          </div>
        </motion.form>
      </div>
    </div>
  );
}
