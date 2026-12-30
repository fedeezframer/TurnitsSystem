import * as React from "react"
import { useParams } from "react-router"
import BrandPreloader, { PublicBookingLoaderContext } from "../components/BrandPreloader"
import { MissingPage } from "./AgendaClosed"
const Catalog = React.lazy(() => import("./StoreCatalogPage"))
const Checkout = React.lazy(() => import("./ProductCheckout"))
export default function StoreCommerceRoute() {
  const {kind,productId}=useParams()
  if(kind&&kind!=="productos")return <MissingPage/>
  return <PublicBookingLoaderContext.Provider value={true}><React.Suspense fallback={<BrandPreloader/>}>
    {productId?<Checkout/>:<Catalog kind={kind==="productos"?"productos":"servicios"}/>}
  </React.Suspense></PublicBookingLoaderContext.Provider>
}
