-- The Signature Ten (hot 12oz / iced 16oz, one price either way)
insert into public.mbc_menu_items (slug, name, subtitle, tier, description, price, iced_only, badge, sort) values
 ('apprentice','Apprentice','Americano','entry','A double shot of our house espresso over water. Clean, bright, nothing in the way.',130,false,null,1),
 ('associate','Associate','House Latte','entry','Double espresso, fresh milk, and a light touch of sweetness. The everyday standard.',140,false,null,2),
 ('specialist','Specialist','Vanilla Latte','core','Vanilla carried through the shot and layered over fresh milk.',145,false,null,3),
 ('hustler','Hustler','Hazelnut Mocha · Extra Shot','core','More espresso, rich chocolate, and hazelnut. Built for the long day.',160,false,null,4),
 ('operator','Operator','Caramel Latte','core','Caramel syrup and sauce melted into the espresso for a smooth two-tone pour.',155,false,'Mentor''s Choice',5),
 ('visionary','Visionary','Matcha Latte · Coffee-Free','signature','Whisked matcha over fresh milk, finished with a fine matcha dust.',175,false,null,6),
 ('founder','Founder','Brown Sugar Latte · Salted Cream','signature','Muscovado and espresso in a dark layered pour under a salted cream crown.',180,false,'Top Seller',7),
 ('strategist','Strategist','Hawaiian Latte · Iced Only','signature','Pineapple and a double shot layered over ice, crowned with whipped coconut cream. A piña colada that drinks like coffee.',200,true,null,8),
 ('closer','Closer','Dark Mocha · Extra Shot','premium','A deep, glossy mocha under salted cream and a fine chocolate dust.',200,false,null,9),
 ('ceo','CEO','The Flagship','premium','Our boldest cup. Brown sugar and chocolate espresso, salted cream, a gold caramel lattice, and a three-bean finish.',220,false,'Flagship',10)
on conflict (slug) do update set name = excluded.name, subtitle = excluded.subtitle, tier = excluded.tier,
  description = excluded.description, price = excluded.price, iced_only = excluded.iced_only,
  badge = excluded.badge, sort = excluded.sort;

-- Gold Member: price is a placeholder (staff can change it in Admin → Membership)
insert into public.mbc_membership_tiers (slug, name, price, discount_pct, perks, sort) values
 ('gold','Gold Member',500,10,
  array['10% off every Signature Ten drink','Order remotely from the studio with your member code','Founding community access'],1)
on conflict (slug) do nothing;
