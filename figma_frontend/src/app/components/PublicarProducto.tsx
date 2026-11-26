import { motion } from "motion/react";
import { CamposPaquete, paqueteVacio, paqueteDesde, paquetePayload, type PaqueteForm } from "./CamposPaquete";
import { ArrowLeft, Upload, X } from "lucide-react";
import { useState, useEffect } from "react";
import { useProducts } from "../context/ProductContext";
import { useUser } from "../context/UserContext";
import { api } from "../../lib/api";
import { EspecificacionesEditor, validateSpecs, emptySpec, type Spec } from "./EspecificacionesTecnicas";
import { optimizarImagen } from "../../lib/imagenes";
import { EditorVariantes, variantesVacias, variantesPayload, problemaVariantes, stockTotal, type VariantesForm } from "./EditorVariantes";
import { BarraPagina } from "./BarraPagina";
import { AsistenteIA, combinarSpecs, type SugerenciaIA } from "./AsistenteIA";

interface PublicarProductoProps {
  onNavigate: (view: string) => void;
}

// Categorías base siempre disponibles para el selector
const CATS_BASE = [
  { code: "electronica", name: "Electronica" },
  { code: "ropa",        name: "Ropa" },
  { code: "hogar",       name: "Hogar" },
  { code: "deportes",    name: "Deportes" },
  { code: "juguetes",    name: "Juguetes" },
  { code: "libros",      name: "Libros" },
  { code: "alimentos",   name: "Alimentos" },
  { code: "otros",       name: "Otros" },
];

interface CategoriaDB { id: number; name: string; code: string }

export function PublicarProducto({ onNavigate }: PublicarProductoProps) {
  const { addProduct } = useProducts();
  const { currentUser } = useUser();

  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [precio, setPrecio] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [variantes, setVariantes] = useState<VariantesForm>(variantesVacias);
  const [categoriaCode, setCategoriaCode] = useState("");
  const [categorias, setCategorias] = useState<CategoriaDB[]>([]);
  const [paquete, setPaquete] = useState<PaqueteForm>(() => paqueteVacio());
  const [ubicacion, setUbicacion] = useState("");
  // Declaración obligatoria del vendedor (derechos de autor y veracidad).
  const [declaracion, setDeclaracion] = useState(false);

  useEffect(() => {
    // Intentar cargar desde DB; si falla o está vacía usar CATS_BASE
    api.get<{ categories: CategoriaDB[] }>("/categories").then(({ categories }) => {
      if (categories && categories.length > 0) {
        setCategorias(categories);
      }
    }).catch(() => {});
  }, []);
  const [imagenes, setImagenes] = useState<string[]>([]);
  const [specs, setSpecs] = useState<Spec[]>([emptySpec()]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const remaining = 5 - imagenes.length;
    const toProcess = Array.from(files).slice(0, remaining);
    toProcess.forEach((file) => {
      optimizarImagen(file).then((result) => setImagenes((prev) => (prev.length >= 5 ? prev : [...prev, result])));
    });
  };

  const removeImage = (index: number) => {
    setImagenes((prev) => prev.filter((_, i) => i !== index));
  };

  const aplicarSugerencia = (s: SugerenciaIA) => {
    setNombre(s.name);
    setDescripcion(s.description);
    if (CATS_BASE.some((c) => c.code === s.category)) setCategoriaCode(s.category);
    setSpecs((prev) => combinarSpecs(prev, s.specifications));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!nombre.trim() || !descripcion.trim() || !precio || !categoriaCode) {
      setError("Por favor completa todos los campos obligatorios.");
      return;
    }

    if (imagenes.length === 0) {
      setError("Agrega al menos una imagen del producto.");
      return;
    }

    if (!declaracion) {
      setError("Debes confirmar que tienes los derechos sobre las imágenes y que la información es veraz.");
      return;
    }

    // Con talla/color el stock es la suma de las combinaciones.
    const errorVariantes = problemaVariantes(variantes);
    if (errorVariantes) {
      setError(errorVariantes);
      return;
    }
    const stock = variantes.activo ? stockTotal(variantes) : Number(cantidad);
    if (!variantes.activo && (!Number.isInteger(stock) || stock < 1 || stock > 9999)) {
      setError("La cantidad disponible debe ser un número entero entre 1 y 9999.");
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
    const sellerName = currentUser?.nombre ?? "Vendedor";
    const sellerId = currentUser?.id ?? "";

    const catObj = categorias.find((c) => c.code === categoriaCode);

    try {
      await addProduct({
        name: nombre.trim(),
        price: parseFloat(precio),
        stock,
        category: categoriaCode,
        image: imagenes[0], // Tomamos la primera imagen del array
        seller: sellerName,
        sellerId,
        description: descripcion.trim(),
        images: imagenes,
        specifications: validSpecs,
        contentDeclaration: declaracion,
        variants: variantesPayload(variantes),
        location: ubicacion.trim() || "Colombia",
        paquete: paquetePayloadValue,
        published: new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" }),
        estado: "activo",
        sellerInfo: { name: sellerName, avatar: "", isCompany: false, companyName: "" },
        categoryId: catObj?.id ?? null,
      });

      onNavigate("mis-productos");
    } catch (err) {
      console.error("Error al publicar el producto:", err);
      setError(
        err instanceof Error
          ? `No se pudo publicar el producto: ${err.message}`
          : "No se pudo publicar el producto. Intenta de nuevo."
      );
    } finally {
      setIsLoading(false);
    }
  }; // Fin de handleSubmit


  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-8">
          <button aria-label="Volver"
            onClick={() => onNavigate("dashboard")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-foreground">Publicar Nuevo Producto</h1>
            <p className="text-sm text-muted-foreground">
              Completa la información de tu producto
            </p>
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
              placeholder="Ej: Camiseta deportiva Nike"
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
                value={categoriaCode}
                onChange={(e) => setCategoriaCode(e.target.value)}
                required
                className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
              >
                <option value="">Seleccionar categoria</option>
                {CATS_BASE.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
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
                  placeholder="0"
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
                min="1"
                max="9999"
                step="1"
                value={variantes.activo ? String(stockTotal(variantes)) : cantidad}
                onChange={(e) => setCantidad(e.target.value.replace(/[^0-9]/g, ""))}
                disabled={variantes.activo}
                required
                placeholder="1"
                className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all"
              />
              <p className="text-xs text-muted-foreground mt-1">
                {variantes.activo ? "Se calcula con las unidades de cada talla/color." : "Cuántas unidades de este mismo producto vas a vender."}
              </p>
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
              placeholder="Describe tu producto en detalle: estado, características, motivo de venta..."
              className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 transition-all resize-none"
            />
          </div>

          {/* Especificaciones (máximo 10) */}
          <EditorVariantes value={variantes} onChange={setVariantes} />

          <EspecificacionesEditor specs={specs} onChange={setSpecs} />

          {/* Imágenes */}
          <div>
            <label className="block text-foreground mb-2 text-sm font-medium">
              Imágenes del producto * (máximo 5)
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
            <p className="text-xs text-muted-foreground mt-2">
              La primera imagen será la imagen principal del anuncio.
            </p>
          </div>

          <AsistenteIA nombre={nombre} categoria={categoriaCode} imagenes={imagenes} onAplicar={aplicarSugerencia} />

          <label className="flex items-start gap-3 cursor-pointer text-sm text-foreground bg-muted/40 border border-border rounded-xl p-4">
            <input
              type="checkbox"
              checked={declaracion}
              onChange={(e) => setDeclaracion(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#1a2e5a]"
              aria-describedby="declaracion-ayuda"
            />
            <span>
              Declaro que las fotos son mías o tengo autorización para usarlas, que la información del producto es
              veraz y que puedo venderlo legalmente.
              <span id="declaracion-ayuda" className="block text-xs text-muted-foreground mt-1">
                Ver{" "}
                <a href="/terminos" target="_blank" rel="noopener" className="text-[#1a2e5a] underline underline-offset-2">
                  Términos y condiciones<span className="sr-only"> (se abre en una pestaña nueva)</span>
                </a>
                . Las publicaciones que lo incumplan pueden ser retiradas.
              </span>
            </span>
          </label>

          <div className="flex gap-4 pt-2">
            <motion.button
              type="button"
              onClick={() => onNavigate("dashboard")}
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
              {isLoading ? "Publicando..." : "Publicar Producto"}
            </motion.button>
          </div>
        </motion.form>
      </div>
    </div>
  );
}
