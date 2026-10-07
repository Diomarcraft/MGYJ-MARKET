import { LayoutGrid, Smartphone, Shirt, Sofa, Dumbbell, ToyBrick, BookOpen, Apple, Package, type LucideIcon } from "lucide-react";

// Categorías del catálogo (los mismos valores que filtra el servidor).
export const CATEGORIAS: { label: string; value: string; icon: LucideIcon }[] = [
  { label: "Todos", value: "todos", icon: LayoutGrid },
  { label: "Electrónica", value: "electronica", icon: Smartphone },
  { label: "Ropa", value: "ropa", icon: Shirt },
  { label: "Hogar", value: "hogar", icon: Sofa },
  { label: "Deportes", value: "deportes", icon: Dumbbell },
  { label: "Juguetes", value: "juguetes", icon: ToyBrick },
  { label: "Libros", value: "libros", icon: BookOpen },
  { label: "Alimentos", value: "alimentos", icon: Apple },
  { label: "Otros", value: "otros", icon: Package },
];

export const RANGOS_PRECIO = [
  { label: "Todos los precios", value: "all" },
  { label: "Hasta $50.000", value: "0-50000" },
  { label: "$50.000 - $200.000", value: "50000-200000" },
  { label: "$200.000 - $500.000", value: "200000-500000" },
  { label: "$500.000 - $2.000.000", value: "500000-2000000" },
  { label: "$2M - $10.000.000", value: "2000000-10000000" },
  { label: "Más de $10.000.000", value: "10000000+" },
  { label: "Rango personalizado", value: "custom" },
];
