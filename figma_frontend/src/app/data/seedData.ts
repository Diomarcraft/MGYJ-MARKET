import type { Producto } from "../context/ProductContext";

export interface SeedUser {
  nombre: string;
  email: string;
  telefono: string;
  rol: "vendedor";
  password: string;
  profileImage: null;
}

// ---------- helpers ----------
const img = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=600&q=80&fit=crop`;

const now = new Date().toLocaleDateString("es-CO", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

function mk(
  id: number,
  name: string,
  price: number,
  category: string,
  image: string,
  seller: string,
  sellerEmail: string,
  description: string,
  images: string[],
  specifications: { label: string; value: string }[],
  location: string
): Producto {
  return {
    id,
    name,
    price,
    category,
    image,
    seller,
    sellerEmail,
    description,
    images,
    specifications,
    location,
    views: Math.floor(Math.random() * 300 + 20),
    published: now,
    estado: "activo",
    sellerInfo: { name: seller, avatar: seller.charAt(0).toUpperCase() },
    reviews: [],
  };
}

// ---------- SEED PRODUCTS ----------
export const SEED_PRODUCTS: Producto[] = [
  // ─── TechStore Colombia – Electrónica ───────────────────────
  mk(
    1001,
    "iPhone 15 Pro Max 256GB",
    5_200_000,
    "electronica",
    img("1592286927505-2fac0f8e0e44"),
    "TechStore Colombia",
    "techstore@mgyjmarket.com",
    "iPhone 15 Pro Max con chip A17 Pro, pantalla Super Retina XDR de 6.7\", sistema de c\xe1mara pro de 48 MP, titanio de grado aeroespacial. Caja sellada, garant\xeda Apple 1 a\xf1o.",
    [
      img("1592286927505-2fac0f8e0e44"),
      img("1511707171634-56d9a9b14be8"),
      img("1510557880182-3d4d3cba35a5"),
    ],
    [
      { label: "Almacenamiento", value: "256 GB" },
      { label: "Color", value: "Titanio negro" },
      { label: "Pantalla", value: '6.7" OLED' },
      { label: "Procesador", value: "Apple A17 Pro" },
      { label: "Garant\xeda", value: "12 meses" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1002,
    "MacBook Pro 14\" M3 Pro",
    12_500_000,
    "electronica",
    img("1496181133206-80ce9b88a853"),
    "TechStore Colombia",
    "techstore@mgyjmarket.com",
    "MacBook Pro con chip M3 Pro, 18 GB de memoria unificada, SSD de 512 GB. Pantalla Liquid Retina XDR de 14.2\". Bater\xeda hasta 18 horas.",
    [
      img("1496181133206-80ce9b88a853"),
      img("1517336714731-489689fd1ca8"),
    ],
    [
      { label: "Procesador", value: "Apple M3 Pro" },
      { label: "RAM", value: "18 GB" },
      { label: "SSD", value: "512 GB" },
      { label: "Pantalla", value: '14.2" Liquid Retina XDR' },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1003,
    "Samsung Smart TV 55\" 4K QLED",
    2_800_000,
    "electronica",
    img("1593305841991-05c297ba4575"),
    "TechStore Colombia",
    "techstore@mgyjmarket.com",
    "Televisi\xf3n Samsung QLED 4K de 55 pulgadas con tecnolog\xeda Quantum Dot, procesador Crystal 4K, Smart TV con Tizen OS. Incluye mando \xfanico y soporte de pared.",
    [img("1593305841991-05c297ba4575")],
    [
      { label: "Resoluci\xf3n", value: "4K UHD (3840x2160)" },
      { label: "Tecnolog\xeda", value: "QLED" },
      { label: "Smart TV", value: "Tizen OS" },
      { label: "Entradas", value: "4x HDMI, 2x USB" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1004,
    "Sony PlayStation 5 + 2 Juegos",
    3_500_000,
    "electronica",
    img("1606144042614-b2417e99c4e3"),
    "TechStore Colombia",
    "techstore@mgyjmarket.com",
    "Consola PlayStation 5 edici\xf3n est\xe1ndar con SSD 825GB, 1 control DualSense inal\xe1mbrico, incluye God of War Ragnar\xf6k y Spider-Man 2. Caja sellada.",
    [img("1606144042614-b2417e99c4e3")],
    [
      { label: "Almacenamiento", value: "825 GB SSD" },
      { label: "Resoluci\xf3n", value: "hasta 8K" },
      { label: "Control", value: "DualSense inal\xe1mbrico" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1005,
    "AirPods Pro 2da Generaci\xf3n",
    950_000,
    "electronica",
    img("1600294037681-c80b4cb5b434"),
    "TechStore Colombia",
    "techstore@mgyjmarket.com",
    "AirPods Pro con cancelaci\xf3n activa de ruido de \xfaltima generaci\xf3n, audio espacial personalizado, resistencia al agua IPX4. Hasta 30h con estuche.",
    [img("1600294037681-c80b4cb5b434")],
    [
      { label: "ANC", value: "S\xed" },
      { label: "Bater\xeda auriculares", value: "6 horas" },
      { label: "Bater\xeda total", value: "30 horas" },
      { label: "Resistencia", value: "IPX4" },
    ],
    "Bogot\xe1, Colombia"
  ),

  // ─── Moda Latina – Ropa ─────────────────────────────────────
  mk(
    1010,
    "Camisa Formal Oxford Hombre",
    89_000,
    "ropa",
    img("1596755094514-f87e34085b2c"),
    "Moda Latina",
    "modalatina@mgyjmarket.com",
    "Camisa formal en tela Oxford 100% algod\xf3n, corte slim fit, disponible en tallas S, M, L, XL. Perfecta para oficina o eventos formales. M\xfaltiples colores disponibles.",
    [img("1596755094514-f87e34085b2c")],
    [
      { label: "Material", value: "100% algod\xf3n Oxford" },
      { label: "Corte", value: "Slim fit" },
      { label: "Tallas", value: "S, M, L, XL" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1011,
    "Vestido Floral de Verano",
    145_000,
    "ropa",
    img("1585487000160-6ebcfceb0d03"),
    "Moda Latina",
    "modalatina@mgyjmarket.com",
    "Vestido casual con estampado floral, tela viscosa liviana, escote en V, largo hasta la rodilla. Perfecto para el clima colombiano. Tallas XS a XL.",
    [img("1585487000160-6ebcfceb0d03")],
    [
      { label: "Material", value: "Viscosa" },
      { label: "Largo", value: "Hasta la rodilla" },
      { label: "Escote", value: "En V" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1012,
    "Jeans Levi's 501 Original",
    220_000,
    "ropa",
    img("1542272604-787c3835535d"),
    "Moda Latina",
    "modalatina@mgyjmarket.com",
    "Jeans cl\xe1sicos Levi's 501 de corte recto, tela denim 100% algod\xf3n de alta resistencia. El jean icono de la moda mundial, disponible en varios tonos.",
    [img("1542272604-787c3835535d")],
    [
      { label: "Marca", value: "Levi's" },
      { label: "Modelo", value: "501 Original" },
      { label: "Material", value: "100% Denim algod\xf3n" },
      { label: "Corte", value: "Recto cl\xe1sico" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1013,
    "Chaqueta de Cuero Genuino",
    380_000,
    "ropa",
    img("1551028719-00167b16eac5"),
    "Moda Latina",
    "modalatina@mgyjmarket.com",
    "Chaqueta de cuero genuino estilo biker con forro interior, cierre YKK, bolsillos laterales y pechero. Dise\xf1o atemporal, perfecta para toda ocasi\xf3n.",
    [img("1551028719-00167b16eac5")],
    [
      { label: "Material", value: "Cuero genuino" },
      { label: "Forro", value: "Poliester s\xe1tin" },
      { label: "Cierre", value: "YKK" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1014,
    "Tenis Nike Air Max 270",
    420_000,
    "ropa",
    img("1542291026-7eec264c27ff"),
    "Moda Latina",
    "modalatina@mgyjmarket.com",
    "Tenis Nike Air Max 270 100% originales, unidad de aire visible m\xe1s grande jamas producida por Nike. Suela resistente, parte superior de malla transpirable.",
    [img("1542291026-7eec264c27ff")],
    [
      { label: "Marca", value: "Nike" },
      { label: "Modelo", value: "Air Max 270" },
      { label: "Tallas", value: "38 - 46" },
      { label: "Garant\xeda", value: "Original Nike" },
    ],
    "Medell\xedn, Colombia"
  ),

  // ─── Casa Perfecta – Hogar ──────────────────────────────────
  mk(
    1020,
    "Juego de Cama King Size Premium",
    280_000,
    "hogar",
    img("1631049307264-da0ec9d70304"),
    "Casa Perfecta",
    "casaperfecta@mgyjmarket.com",
    "Juego de cama king size 6 piezas: s\xe1bana, funda de almohada, funda de edred\xf3n. Tela microfibra 400 hilos, suave y resistente, no se arruga. Varios colores.",
    [img("1631049307264-da0ec9d70304")],
    [
      { label: "Tama\xf1o", value: "King Size" },
      { label: "Piezas", value: "6" },
      { label: "Material", value: "Microfibra 400 hilos" },
    ],
    "Cali, Colombia"
  ),
  mk(
    1021,
    "Set Ollas Antiadherentes 9 Piezas",
    320_000,
    "hogar",
    img("1556909114-f6e7ad7d3136"),
    "Casa Perfecta",
    "casaperfecta@mgyjmarket.com",
    "Set de 9 ollas y sartenes con recubrimiento antiadherente triple capa libre de PFOA. Compatible con todo tipo de cocinas incluyendo inducci\xf3n. Mangos ergon\xf3micos.",
    [img("1556909114-f6e7ad7d3136")],
    [
      { label: "Piezas", value: "9" },
      { label: "Recubrimiento", value: "Antiadherente triple capa" },
      { label: "Compatible", value: "Gas, el\xe9ctrica, inducci\xf3n" },
    ],
    "Cali, Colombia"
  ),
  mk(
    1022,
    "Licuadora Oster Profesional 1200W",
    195_000,
    "hogar",
    img("1570197788417-0e82375c9371"),
    "Casa Perfecta",
    "casaperfecta@mgyjmarket.com",
    "Licuadora Oster profesional de 1200W con jarra de vidrio templado de 1.5 litros, 10 velocidades m\xe1s pulso, cuchillas de acero inoxidable. Garantia 2 a\xf1os.",
    [img("1570197788417-0e82375c9371")],
    [
      { label: "Potencia", value: "1200W" },
      { label: "Capacidad", value: "1.5 litros" },
      { label: "Velocidades", value: "10 + pulso" },
      { label: "Garant\xeda", value: "2 a\xf1os" },
    ],
    "Cali, Colombia"
  ),
  mk(
    1023,
    "L\xe1mpara de Pie LED Regulable",
    185_000,
    "hogar",
    img("1507473885765-e6ed057f782c"),
    "Casa Perfecta",
    "casaperfecta@mgyjmarket.com",
    "L\xe1mpara de pie LED con brazo flexible, 3 tonos de luz (c\xe1lida, neutra, fr\xeda) y 5 niveles de brillo, control t\xe1ctil, puerto USB de carga, ahorro energ\xe9tico.",
    [img("1507473885765-e6ed057f782c")],
    [
      { label: "Potencia", value: "24W LED" },
      { label: "Tonos", value: "3 (c\xe1lida/neutra/fr\xeda)" },
      { label: "Puerto USB", value: "S\xed" },
    ],
    "Cali, Colombia"
  ),
  mk(
    1024,
    "Sof\xe1 Modular 3 Puestos",
    1_850_000,
    "hogar",
    img("1555041469-db4b45f36b2f"),
    "Casa Perfecta",
    "casaperfecta@mgyjmarket.com",
    "Sof\xe1 modular de 3 puestos con estructura en madera maciza, tapizado en tela antimanchas, relleno en espuma de alta densidad. Dise\xf1o contempor\xe1neo escandinavo.",
    [img("1555041469-db4b45f36b2f")],
    [
      { label: "Puestos", value: "3" },
      { label: "Estructura", value: "Madera maciza" },
      { label: "Tapizado", value: "Tela antimanchas" },
      { label: "Color", value: "Gris oxford" },
    ],
    "Cali, Colombia"
  ),

  // ─── SportLife Colombia – Deportes ──────────────────────────
  mk(
    1030,
    "Bicicleta de Monta\xf1a Shimano 21V",
    2_200_000,
    "deportes",
    img("1558618666-fcd25c85cd64"),
    "SportLife Colombia",
    "sportlife@mgyjmarket.com",
    "Bicicleta de monta\xf1a aro 29 con marco de aluminio reforzado, suspensi\xf3n delantera, cambios Shimano de 21 velocidades, frenos de disco mec\xe1nico. Ideal para trail y ciudad.",
    [img("1558618666-fcd25c85cd64")],
    [
      { label: "Aro", value: '29"' },
      { label: "Marco", value: "Aluminio reforzado" },
      { label: "Velocidades", value: "21 Shimano" },
      { label: "Frenos", value: "Disco mec\xe1nico" },
    ],
    "Bucaramanga, Colombia"
  ),
  mk(
    1031,
    "Colchoneta Yoga Profesional 10mm",
    120_000,
    "deportes",
    img("1571019614242-c5c5dee9f50b"),
    "SportLife Colombia",
    "sportlife@mgyjmarket.com",
    "Colchoneta de yoga profesional de 10mm, material NBR antideslizante, superficie texturizada para mejor agarre, incluye correa de transporte. Medidas 183x61cm.",
    [img("1571019614242-c5c5dee9f50b")],
    [
      { label: "Grosor", value: "10mm" },
      { label: "Material", value: "NBR antideslizante" },
      { label: "Medidas", value: "183 x 61 cm" },
    ],
    "Bucaramanga, Colombia"
  ),
  mk(
    1032,
    "Guantes Boxeo Everlast 12oz",
    185_000,
    "deportes",
    img("1591117207239-788bf8de6c3b"),
    "SportLife Colombia",
    "sportlife@mgyjmarket.com",
    "Guantes de boxeo Everlast Pro Style 12oz, cuero sint\xe9tico premium, espuma de alta densidad, cierre de velcro ajustable. Ideales para saco, sparring y entrenamiento.",
    [img("1591117207239-788bf8de6c3b")],
    [
      { label: "Marca", value: "Everlast" },
      { label: "Peso", value: "12 oz" },
      { label: "Material", value: "Cuero sint\xe9tico premium" },
    ],
    "Bucaramanga, Colombia"
  ),
  mk(
    1033,
    "Bal\xf3n F\xfatbol Adidas Tiro Club",
    95_000,
    "deportes",
    img("1535131032629-8aa56a37a5a5"),
    "SportLife Colombia",
    "sportlife@mgyjmarket.com",
    "Bal\xf3n de f\xfatbol Adidas Tiro Club tama\xf1o 5, cubierta de poliuretano resistente, c\xe1mara de b\xfatilo. Dise\xf1o ib\xe9rico cl\xe1sico. Ideal para entrenamiento y partidos amateur.",
    [img("1535131032629-8aa56a37a5a5")],
    [
      { label: "Marca", value: "Adidas" },
      { label: "Tama\xf1o", value: "5" },
      { label: "Material", value: "Poliuretano" },
    ],
    "Bucaramanga, Colombia"
  ),
  mk(
    1034,
    "Mancuernas Ajustables 2–20 kg",
    380_000,
    "deportes",
    img("1534438327655-8f6f8b734e1c"),
    "SportLife Colombia",
    "sportlife@mgyjmarket.com",
    "Set de mancuernas ajustables de 2 a 20 kg por pieza, dise\xf1o con pl\xe1sticos de seguridad, equivalen a 15 pares de mancuernas. Perfectas para entrenar en casa.",
    [img("1534438327655-8f6f8b734e1c")],
    [
      { label: "Rango", value: "2 - 20 kg por pieza" },
      { label: "Equivalencia", value: "15 pares" },
      { label: "Material", value: "Acero con recubrimiento" },
    ],
    "Bucaramanga, Colombia"
  ),

  // ─── JuguetiMundo – Juguetes ─────────────────────────────────
  mk(
    1040,
    "LEGO Star Wars Millennium Falcon",
    450_000,
    "juguetes",
    img("1583847268964-b28dc8f51f92"),
    "JuguetiMundo",
    "juguetemundo@mgyjmarket.com",
    "Set LEGO Star Wars Millennium Falcon con 1351 piezas, incluye 7 minifiguras, cabina de lujo, c\xe1maras de abordar y ca\xf1ones. Para mayores de 9 a\xf1os.",
    [img("1583847268964-b28dc8f51f92")],
    [
      { label: "Piezas", value: "1351" },
      { label: "Minifiguras", value: "7" },
      { label: "Edad", value: "+9 a\xf1os" },
      { label: "Marca", value: "LEGO" },
    ],
    "Barranquilla, Colombia"
  ),
  mk(
    1041,
    "Barbie Dreamhouse Con Accesorios",
    185_000,
    "juguetes",
    img("1591696205602-2f950c417cb9"),
    "JuguetiMundo",
    "juguetemundo@mgyjmarket.com",
    "Casa de sue\xf1os Barbie de 3 pisos con 8 habitaciones, tobog\xe1n, ascensor funcional, 70+ accesorios incluidos. Para ni\xf1as de 3 a\xf1os en adelante. Set completo.",
    [img("1591696205602-2f950c417cb9")],
    [
      { label: "Pisos", value: "3" },
      { label: "Habitaciones", value: "8" },
      { label: "Accesorios", value: "70+" },
      { label: "Edad", value: "+3 a\xf1os" },
    ],
    "Barranquilla, Colombia"
  ),
  mk(
    1042,
    "Hot Wheels Pista Super Loop",
    180_000,
    "juguetes",
    img("1620714223084-8fcacc2d604d"),
    "JuguetiMundo",
    "juguetemundo@mgyjmarket.com",
    "Pista Hot Wheels Super Loop Challenge con 2 loops, lanzador manual, 2 autos incluidos. M\xe1s de 2 metros de pista ensamblable. Horas de diversi\xf3n garantizadas.",
    [img("1620714223084-8fcacc2d604d")],
    [
      { label: "Longitud", value: "+2 metros" },
      { label: "Loops", value: "2" },
      { label: "Autos incluidos", value: "2" },
      { label: "Edad", value: "+5 a\xf1os" },
    ],
    "Barranquilla, Colombia"
  ),
  mk(
    1043,
    "Peluche Oso Gigante 80cm",
    120_000,
    "juguetes",
    img("1559181567-c3190beed7bb"),
    "JuguetiMundo",
    "juguetemundo@mgyjmarket.com",
    "Peluche oso de 80cm de altura, relleno de fibra siliconizada hipo alerg\xe9nica, cubierta en peluche ultra suave. Ideal como regalo o decoraci\xf3n. Apto para todas las edades.",
    [img("1559181567-c3190beed7bb")],
    [
      { label: "Altura", value: "80 cm" },
      { label: "Relleno", value: "Fibra hipo alerg\xe9nica" },
      { label: "Lavable", value: "S\xed" },
    ],
    "Barranquilla, Colombia"
  ),
  mk(
    1044,
    "Monopoly Colombia Edici\xf3n Especial",
    85_000,
    "juguetes",
    img("1606503153255-59d1a15e4a98"),
    "JuguetiMundo",
    "juguetemundo@mgyjmarket.com",
    "Monopoly edici\xf3n Colombia con tablero de las principales ciudades y sitios tur\xedsticos del pa\xeds. Dinero en pesos colombianos, fichas tem\xe1ticas y tarjetas personalizadas.",
    [img("1606503153255-59d1a15e4a98")],
    [
      { label: "Jugadores", value: "2 - 8" },
      { label: "Edad", value: "+8 a\xf1os" },
      { label: "Idioma", value: "Espa\xf1ol" },
    ],
    "Barranquilla, Colombia"
  ),

  // ─── Librería Cultura – Libros ──────────────────────────────
  mk(
    1050,
    "Cien A\xf1os de Soledad – Garc\xeda M\xe1rquez",
    65_000,
    "libros",
    img("1507842217343-583bb7270b66"),
    "Librer\xeda Cultura",
    "libreriacolombia@mgyjmarket.com",
    "Edici\xf3n conmemorativa 50 aniversario de Cien A\xf1os de Soledad de Gabriel Garc\xeda M\xe1rquez. Pasta dura, papel de alta calidad, ilustraciones exclusivas. Premio Nobel.",
    [img("1507842217343-583bb7270b66")],
    [
      { label: "Autor", value: "Gabriel Garc\xeda M\xe1rquez" },
      { label: "Editorial", value: "Alfaguara" },
      { label: "P\xe1ginas", value: "496" },
      { label: "Tapa", value: "Dura" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1051,
    "Sapiens: Breve Historia de la Humanidad",
    55_000,
    "libros",
    img("1512820790803-83ca734da794"),
    "Librer\xeda Cultura",
    "libreriacolombia@mgyjmarket.com",
    "Bestseller mundial de Yuval Noah Harari. Un viaje fascinante desde los primeros humanos hasta la era del big data. Tapa blanda, 584 p\xe1ginas. \xdaltima edici\xf3n en espa\xf1ol.",
    [img("1512820790803-83ca734da794")],
    [
      { label: "Autor", value: "Yuval Noah Harari" },
      { label: "Editorial", value: "Debate" },
      { label: "P\xe1ginas", value: "584" },
      { label: "G\xe9nero", value: "Historia / Ensayo" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1052,
    "El Alquimista – Paulo Coelho",
    42_000,
    "libros",
    img("1544716278-ca5e3f4abd8c"),
    "Librer\xeda Cultura",
    "libreriacolombia@mgyjmarket.com",
    "El libro m\xe1s traducido en la historia de un autor brasile\xf1o. Una novela inspiracional sobre seguir los sue\xf1os y escuchar el coraz\xf3n. Tapa blanda, 177 p\xe1ginas.",
    [img("1544716278-ca5e3f4abd8c")],
    [
      { label: "Autor", value: "Paulo Coelho" },
      { label: "Editorial", value: "Planeta" },
      { label: "P\xe1ginas", value: "177" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1053,
    "C\xf3mo Ganar Amigos e Influir sobre las Personas",
    48_000,
    "libros",
    img("1481627834876-b7833e8f5882"),
    "Librer\xeda Cultura",
    "libreriacolombia@mgyjmarket.com",
    "El cl\xe1sico de Dale Carnegie que ha cambiado millones de vidas. Principios atemporales para mejorar relaciones personales y profesionales. Edici\xf3n revisada y actualizada.",
    [img("1481627834876-b7833e8f5882")],
    [
      { label: "Autor", value: "Dale Carnegie" },
      { label: "Editorial", value: "Debolsillo" },
      { label: "P\xe1ginas", value: "320" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1054,
    "H\xe1bitos At\xf3micos – James Clear",
    52_000,
    "libros",
    img("1491841573634-28140fc7aced"),
    "Librer\xeda Cultura",
    "libreriacolombia@mgyjmarket.com",
    "La gu\xeda definitiva para construir buenos h\xe1bitos y romper con los malos. James Clear combina neurociencia, psicolog\xeda y biolog\xeda de manera accesible. Best Seller #1 NYT.",
    [img("1491841573634-28140fc7aced")],
    [
      { label: "Autor", value: "James Clear" },
      { label: "Editorial", value: "Paidos" },
      { label: "P\xe1ginas", value: "336" },
    ],
    "Bogot\xe1, Colombia"
  ),

  // ─── Mercado Fresco – Alimentos ─────────────────────────────
  mk(
    1060,
    "Caf\xe9 Juan Valdez Premium 500g",
    38_000,
    "alimentos",
    img("1611854779393-1b2da9d400fe"),
    "Mercado Fresco",
    "mercadofresco@mgyjmarket.com",
    "Caf\xe9 Juan Valdez 100% colombiano molido premium, mezcla de los mejores granos de las regiones cafeteras de Colombia. Tostado oscuro, arom\xe1tico e intenso. Bolsa hermética 500g.",
    [img("1611854779393-1b2da9d400fe")],
    [
      { label: "Origen", value: "Colombia" },
      { label: "Contenido", value: "500 g" },
      { label: "Tipo", value: "Molido" },
      { label: "Tostado", value: "Oscuro" },
    ],
    "Armenia, Quind\xedo"
  ),
  mk(
    1061,
    "Chocolate Luker Cacao 70% x200g",
    25_000,
    "alimentos",
    img("1549007994-cb92caebd54b"),
    "Mercado Fresco",
    "mercadofresco@mgyjmarket.com",
    "Chocolate de mesa Luker con 70% cacao colombiano puro, sin az\xfacar a\xf1adida, perfecto para repostería y bebidas calientes. Producci\xf3n art\xe9sanal, comercio justo.",
    [img("1549007994-cb92caebd54b")],
    [
      { label: "Cacao", value: "70%" },
      { label: "Contenido", value: "200 g" },
      { label: "Az\xfacar", value: "Sin a\xf1adir" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1062,
    "Aceite de Coco Org\xe1nico 500ml",
    45_000,
    "alimentos",
    img("1559181567-c3190beed7bb"),
    "Mercado Fresco",
    "mercadofresco@mgyjmarket.com",
    "Aceite de coco virgen extra org\xe1nico, extra\xeddo en fr\xedo, sin refinar. Rico en \xe1cidos grasos de cadena media. Certificado org\xe1nico USDA. \xdasos: cocina, cosmética, belleza.",
    [img("1559181567-c3190beed7bb")],
    [
      { label: "Contenido", value: "500 ml" },
      { label: "Extracci\xf3n", value: "En fr\xedo" },
      { label: "Certificaci\xf3n", value: "Org\xe1nico USDA" },
    ],
    "Tumaco, Nari\xf1o"
  ),
  mk(
    1063,
    "Granola Artesanal Frutos Rojos 1kg",
    35_000,
    "alimentos",
    img("1493770348161-369560ae357d"),
    "Mercado Fresco",
    "mercadofresco@mgyjmarket.com",
    "Granola artesanal con avena integral, fr\xedos rojos deshidratados (ar\xe1ndanos, fresa, mora), semillas de ch\xeda, miel de abejas pura. Sin conservantes ni colorantes artificiales.",
    [img("1493770348161-369560ae357d")],
    [
      { label: "Contenido", value: "1 kg" },
      { label: "Sin conservantes", value: "S\xed" },
      { label: "Frutos rojos", value: "Ar\xe1ndano, fresa, mora" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1064,
    "Miel de Abejas Pura 500ml",
    28_000,
    "alimentos",
    img("1490818715691-35b8bd3b0b17"),
    "Mercado Fresco",
    "mercadofresco@mgyjmarket.com",
    "Miel de abejas 100% pura sin adici\xf3n de az\xfacares ni adulterantes, extra\xedda artesanalmente de colmenas en zonas rurales colombianas. Cristalizaci\xf3n natural, sellada al vac\xedo.",
    [img("1490818715691-35b8bd3b0b17")],
    [
      { label: "Contenido", value: "500 ml" },
      { label: "Tipo", value: "Cruda sin procesar" },
      { label: "Origen", value: "Boyac\xe1, Colombia" },
    ],
    "Tunja, Boyac\xe1"
  ),

  // ─── AutoMarket – Vehículos ─────────────────────────────────
  mk(
    1070,
    "Moto Honda CB190R 2024",
    14_500_000,
    "otros",
    img("1568772585407-9361f9bf3a87"),
    "AutoMarket Colombia",
    "automarket@mgyjmarket.com",
    "Moto Honda CB190R 2024 con motor monocil\xedndrico 184.4cc, inyecci\xf3n electr\xf3nica, frenos ABS, llanta trasera de 130mm. Color negro mate. Soat y tecnom\xe9canica al d\xeda.",
    [img("1568772585407-9361f9bf3a87")],
    [
      { label: "Motor", value: "184.4 cc" },
      { label: "Frenos", value: "ABS" },
      { label: "A\xf1o", value: "2024" },
      { label: "Color", value: "Negro mate" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1071,
    "Bicicleta El\xe9ctrica Plegable 250W",
    3_200_000,
    "otros",
    img("1623639637764-5a4d23f29bde"),
    "AutoMarket Colombia",
    "automarket@mgyjmarket.com",
    "Bicicleta el\xe9ctrica plegable con motor 250W, bater\xeda de liti\xf3 36V 10Ah, autonomía 50km, velocidad m\xe1xima 25km/h, 7 velocidades Shimano, peso 22kg. Plegable para transporte.",
    [img("1623639637764-5a4d23f29bde")],
    [
      { label: "Motor", value: "250W" },
      { label: "Autonom\xeda", value: "50 km" },
      { label: "Velocidad m\xe1x", value: "25 km/h" },
      { label: "Plegable", value: "S\xed" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1072,
    "Scooter El\xe9ctrico Xiaomi Pro 2",
    4_500_000,
    "otros",
    img("1558618047-3c8c76ca7d13"),
    "AutoMarket Colombia",
    "automarket@mgyjmarket.com",
    "Patineta el\xe9ctrica Xiaomi Mi Scooter Pro 2 con motor 300W, autonomía 45km, velocidad m\xe1xima 25km/h, freno regenerativo, aplicaci\xf3n m\xf3vil, plegable en 3 segundos.",
    [img("1558618047-3c8c76ca7d13")],
    [
      { label: "Motor", value: "300W" },
      { label: "Autonom\xeda", value: "45 km" },
      { label: "App m\xf3vil", value: "S\xed" },
      { label: "Peso", value: "14.2 kg" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1073,
    "Toyota Corolla 2022 At. Full Equipo",
    85_000_000,
    "otros",
    img("1494976388531-d1058494cdd8"),
    "AutoMarket Colombia",
    "automarket@mgyjmarket.com",
    "Toyota Corolla 2022 autom\xe1tico full equipo, 1.8L h\xedbrido, pantalla t\xe1ctil 8\", c\xe1mara reversa, sensores de estacionamiento, control de velocidad adaptativo. 28.000 km.",
    [img("1494976388531-d1058494cdd8")],
    [
      { label: "A\xf1o", value: "2022" },
      { label: "Motor", value: "1.8L H\xedbrido" },
      { label: "Transmisi\xf3n", value: "Autom\xe1tica" },
      { label: "Km", value: "28.000" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1074,
    "Cuatrimoto ATV 250cc Off-Road",
    12_800_000,
    "otros",
    img("1530362502708-b5803971bfa4"),
    "AutoMarket Colombia",
    "automarket@mgyjmarket.com",
    "Cuatrimoto ATV 250cc todo terreno con suspensi\xf3n doble, frenos hidr\xe1ulicos, cadena reforzada, parach\xf3ques delantero. Ideal para finca, monta\xf1a y travesias. Arranque el\xe9ctrico.",
    [img("1530362502708-b5803971bfa4")],
    [
      { label: "Motor", value: "250 cc" },
      { label: "Transmisi\xf3n", value: "Autom\xe1tica" },
      { label: "Frenos", value: "Hidr\xe1ulicos" },
      { label: "Arranque", value: "El\xe9ctrico" },
    ],
    "Villavicencio, Meta"
  ),

  // ─── ProServicios – Servicios ───────────────────────────────
  mk(
    1080,
    "Dise\xf1o Logo Profesional Completo",
    350_000,
    "otros",
    img("1561070791-2526d30994b5"),
    "ProServicios",
    "proservicios@mgyjmarket.com",
    "Paquete de dise\xf1o de identidad visual: logo en vectores (AI, EPS, SVG, PNG), paleta de colores, tipograf\xeda, manual de marca. 3 propuestas iniciales, cambios ilimitados. Entrega 5 d\xedas.",
    [img("1561070791-2526d30994b5")],
    [
      { label: "Formatos", value: "AI, EPS, SVG, PNG, PDF" },
      { label: "Propuestas", value: "3 iniciales" },
      { label: "Revisiones", value: "Ilimitadas" },
      { label: "Entrega", value: "5 d\xedas h\xe1biles" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1081,
    "Desarrollo Sitio Web Completo",
    2_500_000,
    "otros",
    img("1498050108023-c5249f4df085"),
    "ProServicios",
    "proservicios@mgyjmarket.com",
    "Dise\xf1o y desarrollo de sitio web profesional: hasta 8 p\xe1ginas, dise\xf1o responsivo, formulario de contacto, integraci\xf3n SEO b\xe1sico, hosting primer a\xf1o incluido, dominio .com.",
    [img("1498050108023-c5249f4df085")],
    [
      { label: "P\xe1ginas", value: "Hasta 8" },
      { label: "Responsive", value: "S\xed" },
      { label: "SEO B\xe1sico", value: "Incluido" },
      { label: "Hosting", value: "1 a\xf1o incluido" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1082,
    "Clases Ingl\xe9s Online 10 Horas",
    250_000,
    "otros",
    img("1523050854058-8df90110c9f1"),
    "ProServicios",
    "proservicios@mgyjmarket.com",
    "Paquete de 10 horas de clases de ingl\xe9s online 1 a 1 con tutor nativo. Metodolog\xeda comunicativa, material digital incluido, horario flexible. Todos los niveles. Certificado.",
    [img("1523050854058-8df90110c9f1")],
    [
      { label: "Horas", value: "10" },
      { label: "Modalidad", value: "Online 1 a 1" },
      { label: "Tutor", value: "Hablante nativo" },
      { label: "Certificado", value: "S\xed" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1083,
    "Sesi\xf3n Fotograf\xeda Profesional",
    500_000,
    "otros",
    img("1542621334-a254cf47db73"),
    "ProServicios",
    "proservicios@mgyjmarket.com",
    "Sesi\xf3n fotogr\xe1fica profesional de 2 horas: retrato, producto o evento. 50 fotos editadas en alta resoluci\xf3n, entrega en 48h. Equipo profesional Canon. Bogot\xe1 y alrededores.",
    [img("1542621334-a254cf47db73")],
    [
      { label: "Duraci\xf3n", value: "2 horas" },
      { label: "Fotos editadas", value: "50" },
      { label: "Entrega", value: "48 horas" },
      { label: "Equipo", value: "Canon 5D Mark IV" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1084,
    "Asesor\xeda Jur\xeddica 1 Hora",
    180_000,
    "otros",
    img("1521791136064-7986c2920216"),
    "ProServicios",
    "proservicios@mgyjmarket.com",
    "Consulta legal online de 1 hora con abogado titulado. \xc1reas: derecho civil, comercial, laboral, familia. Incluye resumen escrito de la asesor\xeda. Confidencial y profesional.",
    [img("1521791136064-7986c2920216")],
    [
      { label: "Duraci\xf3n", value: "1 hora" },
      { label: "Modalidad", value: "Online / Presencial" },
      { label: "Resumen escrito", value: "Incluido" },
      { label: "\xc1reas", value: "Civil, comercial, laboral" },
    ],
    "Bogot\xe1, Colombia"
  ),

  // ─── BazarTotal – Otros ─────────────────────────────────────
  mk(
    1090,
    "Guitarra Ac\xfastica Yamaha F310",
    680_000,
    "otros",
    img("1510915361894-db8b60106cb1"),
    "BazarTotal",
    "bazartotal@mgyjmarket.com",
    "Guitarra ac\xfastica Yamaha F310 cuerpo dreadnought, tapa de abeto s\xf3lido, aros y fondo de meranti, m\xe1stil de nato. Incluye funda y pu\xfaa. Perfecta para principiantes y avanzados.",
    [img("1510915361894-db8b60106cb1")],
    [
      { label: "Marca", value: "Yamaha" },
      { label: "Modelo", value: "F310" },
      { label: "Tipo", value: "Ac\xfastica Dreadnought" },
      { label: "Incluye", value: "Funda + pu\xfaa" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1091,
    "Kit Fotograf\xeda Profesional Completo",
    1_200_000,
    "otros",
    img("1516035069371-29a1b244cc32"),
    "BazarTotal",
    "bazartotal@mgyjmarket.com",
    "Kit fotograf\xeda con c\xe1mara semiprofesional, tripo\xe9 aluminum, bolso de transporte, 2 bater\xedas extras, filtros UV y polarizador. Ideal para fotograf\xeda de paisaje y retrato.",
    [img("1516035069371-29a1b244cc32")],
    [
      { label: "C\xe1mara", value: "Semiprofesional 24MP" },
      { label: "Trip\xf3de", value: "Aluminio reforzado" },
      { label: "Bater\xedas extra", value: "2" },
    ],
    "Medell\xedn, Colombia"
  ),
  mk(
    1092,
    "Mesa de Madera Maciza Comedor 6 puestos",
    950_000,
    "otros",
    img("1555041469-db4b45f36b2f"),
    "BazarTotal",
    "bazartotal@mgyjmarket.com",
    "Mesa de comedor en madera maciza de cedro colombiano, 6 puestos, 160x80cm, acabado barniz mate natural. Fabricaci\xf3n artesanal cartagenera, entrega a domicilio Bogot\xe1.",
    [img("1555041469-db4b45f36b2f")],
    [
      { label: "Material", value: "Cedro colombiano macizo" },
      { label: "Medidas", value: "160 x 80 cm" },
      { label: "Puestos", value: "6" },
      { label: "Acabado", value: "Barniz mate" },
    ],
    "Cartagena, Bol\xedvar"
  ),
  mk(
    1093,
    "Colecci\xf3n Relojes Vintage Anos 70-80",
    780_000,
    "otros",
    img("1524592094714-0f0654e359a3"),
    "BazarTotal",
    "bazartotal@mgyjmarket.com",
    "Lote de 3 relojes vintage originales de los a\xf1os 70-80, marcas Citizen, Seiko y Tissot, todos funcionando y revisados por relojero. Perfectos para colecci\xf3n o uso diario.",
    [img("1524592094714-0f0654e359a3")],
    [
      { label: "Piezas", value: "3 relojes" },
      { label: "Marcas", value: "Citizen, Seiko, Tissot" },
      { label: "D\xe9cada", value: "1970-1980" },
      { label: "Estado", value: "Funcionando, revisados" },
    ],
    "Bogot\xe1, Colombia"
  ),
  mk(
    1094,
    "Amplificador Guitarra Fender 15W",
    450_000,
    "otros",
    img("1593697972672-16a4cce8f57f"),
    "BazarTotal",
    "bazartotal@mgyjmarket.com",
    "Amplificador Fender Frontman 15G de 15 vatios con parlante 8 pulgadas, control de ganancia, tono, reverb. Canal limpio y overdrive. Perfecto para pr\xe1ctica en casa o estudio.",
    [img("1593697972672-16a4cce8f57f")],
    [
      { label: "Marca", value: "Fender" },
      { label: "Potencia", value: "15W" },
      { label: "Parlante", value: '8"' },
      { label: "Canales", value: "Limpio + Overdrive" },
    ],
    "Medell\xedn, Colombia"
  ),
];

// ---------- SEED VENDOR USERS ----------
export const SEED_VENDORS: SeedUser[] = [
  { nombre: "TechStore Colombia", email: "techstore@mgyjmarket.com", telefono: "+57 300 111 0001", rol: "vendedor", password: "TechStore@2026", profileImage: null },
  { nombre: "Moda Latina", email: "modalatina@mgyjmarket.com", telefono: "+57 300 111 0002", rol: "vendedor", password: "ModaLatina@2026", profileImage: null },
  { nombre: "Casa Perfecta", email: "casaperfecta@mgyjmarket.com", telefono: "+57 300 111 0003", rol: "vendedor", password: "CasaPerfecta@2026", profileImage: null },
  { nombre: "SportLife Colombia", email: "sportlife@mgyjmarket.com", telefono: "+57 300 111 0004", rol: "vendedor", password: "SportLife@2026", profileImage: null },
  { nombre: "JuguetiMundo", email: "juguetemundo@mgyjmarket.com", telefono: "+57 300 111 0005", rol: "vendedor", password: "Juguete@2026", profileImage: null },
  { nombre: "Librer\xeda Cultura", email: "libreriacolombia@mgyjmarket.com", telefono: "+57 300 111 0006", rol: "vendedor", password: "Libreria@2026", profileImage: null },
  { nombre: "Mercado Fresco", email: "mercadofresco@mgyjmarket.com", telefono: "+57 300 111 0007", rol: "vendedor", password: "Mercado@2026", profileImage: null },
  { nombre: "AutoMarket Colombia", email: "automarket@mgyjmarket.com", telefono: "+57 300 111 0008", rol: "vendedor", password: "AutoMarket@2026", profileImage: null },
  { nombre: "ProServicios", email: "proservicios@mgyjmarket.com", telefono: "+57 300 111 0009", rol: "vendedor", password: "ProServ@2026", profileImage: null },
  { nombre: "BazarTotal", email: "bazartotal@mgyjmarket.com", telefono: "+57 300 111 0010", rol: "vendedor", password: "BazarTotal@2026", profileImage: null },
];
