import test from "node:test"
import assert from "node:assert/strict"
import { productIntent, soldQuantity, stockAfterSale } from "../src/migrated/panel/otturn-products.ts"

test("interpreta consultas y ventas de productos",()=>{
  assert.equal(productIntent("¿Qué productos tengo disponibles?"),"list")
  assert.equal(productIntent("Vendí 2 shampoo"),"sell")
  assert.equal(productIntent("Se vendieron tres productos"),"sell")
  assert.equal(productIntent("Registrá una venta de shampoo"),"sell")
  assert.equal(productIntent("Pausame el producto shampoo"),"pause")
  assert.equal(productIntent("Reactivá el producto shampoo"),"activate")
  assert.equal(productIntent("No quiero vender productos"),undefined)
  assert.equal(productIntent("Mostrame los servicios"),undefined)
})
test("valida cantidades y stock antes de preparar el cambio",()=>{
  assert.equal(soldQuantity("Vendí 2 shampoo"),2)
  assert.equal(soldQuantity("Se vendieron tres productos"),3)
  assert.equal(soldQuantity("Vendí shampoo"),undefined)
  assert.equal(soldQuantity("0"),undefined)
  assert.equal(stockAfterSale(5,2),3)
  assert.equal(stockAfterSale(5,5),0)
  assert.equal(stockAfterSale(5,6),undefined)
  assert.equal(stockAfterSale(null,1),undefined)
  assert.equal(stockAfterSale(5,0),undefined)
})
