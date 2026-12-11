import {
  Amphora,
  Apple,
  Banana,
  Bean,
  Beef,
  Beer,
  Bubbles,
  Cake,
  Candy,
  Carrot,
  Cherry,
  ChefHat,
  Citrus,
  Clover,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Droplet,
  Drumstick,
  Egg,
  Fish,
  Flower2,
  Gem,
  Grape,
  Hop,
  IceCreamCone,
  Leaf,
  LeafyGreen,
  Milk,
  Nut,
  Palette,
  PawPrint,
  Pizza,
  Salad,
  Sandwich,
  Shirt,
  Shrub,
  Soup,
  Spool,
  Sprout,
  Store,
  TreeDeciduous,
  Wheat,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import { createElement, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A picture for a product, chosen from its name first ("Heirloom tomatoes",
 * "Duck eggs") and its category second. Purely decorative: the product's
 * name is always written next to it.
 */
const BY_NAME: [RegExp, LucideIcon][] = [
  [/\beggs?\b/i, Egg],
  [/\bhoney|bees?wax|comb\b/i, Droplet],
  [/\b(milk|cream|butter|yogurt|kefir)\b/i, Milk],
  [/\bcheese|chevre|feta|gouda|cheddar\b/i, Milk],
  [/\bbeef|steak|lamb|pork|bison|veal|goat meat|sausage|bacon|jerky|ham\b/i, Beef],
  [/\bchicken|turkey|duck|poultry|quail\b/i, Drumstick],
  [/\bfish|salmon|tuna|cod|halibut|trout|shrimp|crab|oyster|seafood|clam|mussel/i, Fish],
  [/\bice cream|gelato|popsicle|frozen/i, IceCreamCone],
  [/\bcookies?|biscotti|brownies?|bars?\b/i, Cookie],
  [/\bcakes?|cupcakes?|pies?|tarts?|pastr|donuts?|doughnuts?|muffins?|scones?/i, Cake],
  [/\bcroissants?|bread|loaf|loaves|baguette|bagels?|rolls?|sourdough|focaccia|tortillas?/i, Croissant],
  [/\bcand(y|ies)|chocolate|fudge|caramel|toffee|lollipop|brittle/i, Candy],
  [/\bcoffee|espresso|tea\b|chai/i, Coffee],
  [/\bwine|cider|mead\b/i, Wine],
  [/\bbeer|ale\b|kombucha|brew/i, Beer],
  [/\bhops?\b/i, Hop],
  [/\bjuice|lemonade|soda|drink|smoothie|beverage/i, CupSoda],
  [/\bpizza/i, Pizza],
  [/\bsandwich|burger|wrap|taco|burrito|tamale|empanada|dumpling/i, Sandwich],
  [/\bsoup|stew|chili|curry|broth/i, Soup],
  [/\bsalad|greens|lettuce|spinach|kale|chard|arugula|microgreens|cabbage|collard|bok choy/i, LeafyGreen],
  [/\bjam|jelly|preserves|marmalade|salsa|sauce|pickles?|chutney|relish|syrup|vinegar|oil\b/i, Amphora],
  [/\bsoap|lotion|balm|salve|candles?|bath|skin|body/i, Bubbles],
  [/\bjewel|earrings?|necklace|bracelet|rings?\b|beads?/i, Gem],
  [/\bknit|yarn|wool|fiber|quilt|sewn|sewing|fabric|textile/i, Spool],
  [/\bshirts?|clothing|apparel|hats?|scarf|scarves|socks|dress/i, Shirt],
  [/\bpaint|print|art\b|artwork|photograph|pottery|ceramic|wood|glass/i, Palette],
  [/\bdog|cat|pet\b|pets\b|treats for/i, PawPrint],
  [/\bapples?\b|pears?\b/i, Apple],
  [/\bbananas?/i, Banana],
  [/\bcherr(y|ies)|plums?|peach(es)?|apricots?|nectarines?|berr(y|ies)|strawberr|blueberr|raspberr|blackberr|currants?/i, Cherry],
  [/\bgrapes?\b|raisins?/i, Grape],
  [/\blemons?|limes?|oranges?|citrus|grapefruit|tangerines?|mandarins?|melons?|watermelon/i, Citrus],
  [/\bcarrots?|beets?|radish|turnips?|parsnips?|potato|yams?|onions?|garlic|leeks?|shallots?|ginger/i, Carrot],
  [/\bbeans?|peas?\b|lentils?|edamame/i, Bean],
  [/\bnuts?\b|almonds?|walnuts?|pecans?|hazelnuts?|pistachios?|peanuts?|chestnuts?/i, Nut],
  [/\bwheat|grains?|flour|oats?|barley|rice|corn\b|cornmeal|quinoa|seeds?\b/i, Wheat],
  [/\bbasil|cilantro|dill|parsley|mint|thyme|rosemary|sage|oregano|lavender|herbs?|chives/i, Sprout],
  [/\bflowers?|bouquets?|roses?|tulips?|dahlias?|peon(y|ies)|lil(y|ies)|sunflowers?|zinnias?|daffodils?|asters?|celosia|snapdragons?|alstroemeria|delphinium|gladiol/i, Flower2],
  [/\btrees?|saplings?|fruit trees?/i, TreeDeciduous],
  [/\bplants?|starts?|seedlings?|succulents?|shrubs?|perennials?|annuals?|nursery/i, Shrub],
  [/\bmushrooms?|shiitake|oyster mushroom|chanterelle/i, Clover],
  [/\btomato|peppers?|squash|zucchini|cucumbers?|eggplant|pumpkins?|broccoli|cauliflower|asparagus|celery|okra|vegetables?/i, Salad],
  [/\bmeals?|prepared|catering|food truck|hot food|plates?/i, ChefHat],
];

const BY_CATEGORY: [RegExp, LucideIcon][] = [
  [/vegetables|herbs/i, Carrot],
  [/fruit|berries/i, Apple],
  [/dairy/i, Milk],
  [/protein/i, Beef],
  [/bakery/i, Croissant],
  [/ready to eat|concession/i, ChefHat],
  [/processed/i, Amphora],
  [/arts|crafts/i, Palette],
  [/flowers/i, Flower2],
  [/nursery/i, Shrub],
  [/nuts/i, Nut],
  [/grains|cereals|seeds/i, Wheat],
  [/agri/i, Leaf],
];

export function productIcon(name: string, category?: string | null): LucideIcon {
  for (const [pattern, icon] of BY_NAME) if (pattern.test(name)) return icon;
  if (category) for (const [pattern, icon] of BY_CATEGORY) if (pattern.test(category)) return icon;
  return Store;
}

/** Icon for a broad product code (PRODUCT_CODES). */
const BY_CODE: Record<string, LucideIcon> = {
  fresh_produce: Carrot,
  meat: Beef,
  dairy: Milk,
  eggs: Egg,
  herbs: Sprout,
  crafts: Palette,
  prepared_food: ChefHat,
  baked_goods: Croissant,
  flowers: Flower2,
  honey: Droplet,
  preserves: Amphora,
  wine: Wine,
  oils_vinegars: Amphora,
};

export function productCodeIcon(code: string): LucideIcon {
  return BY_CODE[code] ?? Store;
}

/** The icon for a product code, as an element. */
export function ProductCodeIcon({ code, ...props }: { code: string } & ComponentProps<LucideIcon>) {
  return createElement(productCodeIcon(code), props);
}

/** A round, tinted badge holding a product icon. */
export function ProductIconBadge({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400',
        className,
      )}
    >
      <Icon className="size-4" strokeWidth={1.75} />
    </span>
  );
}
